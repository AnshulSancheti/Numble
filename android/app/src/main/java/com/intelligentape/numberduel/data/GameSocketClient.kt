package com.intelligentape.numberduel.data

import com.intelligentape.numberduel.model.GameSession
import com.intelligentape.numberduel.model.GameSnapshot
import com.intelligentape.numberduel.model.GuessResult
import com.intelligentape.numberduel.model.SessionResult
import com.intelligentape.numberduel.model.toGameSnapshot
import java.io.Closeable
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject

class GameServerException(val code: String, message: String) : Exception(message)

class GameSocketClient(
    private val serverUrl: String,
    private val listener: Listener,
) : Closeable {
    interface Listener {
        fun onSnapshot(snapshot: GameSnapshot)
        fun onSessionEnded(message: String)
        fun onDisconnected()
    }

    private val client = OkHttpClient.Builder()
        .pingInterval(20, TimeUnit.SECONDS)
        .build()
    private val connectionMutex = Mutex()
    private val requestCounter = AtomicLong(1)
    private val pendingRequests = ConcurrentHashMap<String, CompletableDeferred<JSONObject?>>()

    @Volatile
    private var socket: WebSocket? = null

    @Volatile
    private var activeRoomCode: String? = null

    suspend fun create(displayName: String): SessionResult {
        disconnect()
        return post("/rooms", JSONObject().put("displayName", displayName)).toSessionResult()
    }

    suspend fun join(roomCode: String, displayName: String): SessionResult {
        disconnect()
        val normalizedRoomCode = roomCode.trim().uppercase()
        return post(
            "/rooms/$normalizedRoomCode/join",
            JSONObject().put("displayName", displayName),
        ).toSessionResult()
    }

    suspend fun resumeSession(session: GameSession): GameSnapshot {
        if (activeRoomCode != session.roomCode) {
            disconnect()
            activeRoomCode = session.roomCode
        }
        val result = request(
            "resume_game",
            JSONObject()
                .put("gameId", session.gameId)
                .put("playerId", session.playerId)
                .put("sessionToken", session.sessionToken),
        ) ?: error("The game server returned no resume data.")
        return result.getJSONObject("snapshot").toGameSnapshot()
    }

    suspend fun setSecret(gameId: String, secret: String) {
        request("set_secret", JSONObject().put("gameId", gameId).put("secret", secret))
    }

    suspend fun submitGuess(gameId: String, guess: String): GuessResult {
        val result = request(
            "submit_guess",
            JSONObject().put("gameId", gameId).put("guess", guess),
        ) ?: error("The game server returned no guess result.")
        return GuessResult(
            matchingDigits = result.getInt("matchingDigits"),
            exactPositions = result.getInt("exactPositions"),
            won = result.getBoolean("won"),
        )
    }

    suspend fun requestRematch(gameId: String) {
        request("request_rematch", JSONObject().put("gameId", gameId))
    }

    suspend fun leave(gameId: String) {
        request("leave_game", JSONObject().put("gameId", gameId))
    }

    suspend fun snapshot(gameId: String): GameSnapshot {
        val result = request("get_snapshot", JSONObject().put("gameId", gameId))
            ?: error("The game server returned no snapshot.")
        return result.getJSONObject("snapshot").toGameSnapshot()
    }

    fun disconnect() {
        val current = socket
        socket = null
        activeRoomCode = null
        current?.close(1000, "Client closed")
        failPending(Exception("The game connection was closed."))
    }

    override fun close() {
        disconnect()
        client.dispatcher.executorService.shutdown()
        client.connectionPool.evictAll()
    }

    private suspend fun request(type: String, fields: JSONObject): JSONObject? {
        val roomCode = activeRoomCode ?: throw Exception("No active room session.")
        val activeSocket = ensureConnected(roomCode)
        val requestId = "android-${System.currentTimeMillis()}-${requestCounter.getAndIncrement()}"
        val result = CompletableDeferred<JSONObject?>()
        pendingRequests[requestId] = result

        val message = JSONObject(fields.toString())
            .put("type", type)
            .put("requestId", requestId)
        if (!activeSocket.send(message.toString())) {
            pendingRequests.remove(requestId)
            throw Exception("Could not send the request to the game server.")
        }

        return try {
            withTimeout(12_000) { result.await() }
        } finally {
            pendingRequests.remove(requestId)
        }
    }

    private suspend fun ensureConnected(roomCode: String): WebSocket = connectionMutex.withLock {
        socket?.let { return it }
        if (!serverUrl.startsWith("ws://") && !serverUrl.startsWith("wss://")) {
            throw Exception("Configure NUMBER_DUEL_SERVER_URL with a ws:// or wss:// endpoint.")
        }

        kotlinx.coroutines.suspendCancellableCoroutine { continuation ->
            val request = Request.Builder().url("${serverUrl.trimEnd('/')}/rooms/$roomCode/ws").build()
            lateinit var candidate: WebSocket
            candidate = client.newWebSocket(request, object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) {
                    socket = webSocket
                    if (continuation.isActive) continuation.resume(webSocket)
                }

                override fun onMessage(webSocket: WebSocket, text: String) {
                    handleMessage(text)
                }

                override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                    webSocket.close(code, reason)
                }

                override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                    handleDisconnect(webSocket)
                }

                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                    if (continuation.isActive) {
                        continuation.resumeWithException(
                            Exception("Could not connect to the Number Duel server.", t),
                        )
                    }
                    handleDisconnect(webSocket)
                }
            })
            continuation.invokeOnCancellation { candidate.cancel() }
        }
    }

    private fun handleMessage(text: String) {
        val message = runCatching { JSONObject(text) }.getOrNull() ?: return
        when (message.optString("type")) {
            "response" -> {
                val requestId = message.optString("requestId")
                val pending = pendingRequests.remove(requestId) ?: return
                if (message.optBoolean("ok")) {
                    pending.complete(message.optJSONObject("data"))
                } else {
                    val error = message.optJSONObject("error")
                    pending.completeExceptionally(
                        GameServerException(
                            code = error?.optString("code") ?: "SERVER_ERROR",
                            message = error?.optString("message")
                                ?: "The game server could not process that request.",
                        ),
                    )
                }
            }

            "game_snapshot" -> runCatching {
                message.getJSONObject("snapshot").toGameSnapshot()
            }.onSuccess(listener::onSnapshot)

            "session_ended" -> listener.onSessionEnded(
                message.optString("message", "This game is no longer available."),
            )
        }
    }

    private fun handleDisconnect(closedSocket: WebSocket) {
        if (socket !== closedSocket) return
        socket = null
        failPending(Exception("The connection to the game server was interrupted."))
        listener.onDisconnected()
    }

    private fun failPending(error: Exception) {
        pendingRequests.values.forEach { it.completeExceptionally(error) }
        pendingRequests.clear()
    }

    private suspend fun post(path: String, fields: JSONObject): JSONObject = withContext(Dispatchers.IO) {
        if (!serverUrl.startsWith("ws://") && !serverUrl.startsWith("wss://")) {
            throw Exception(
                "Configure NUMBER_DUEL_SERVER_URL with a ws:// or wss:// server base URL.",
            )
        }
        val httpBase = when {
            serverUrl.startsWith("wss://") -> "https://${serverUrl.removePrefix("wss://")}"
            else -> "http://${serverUrl.removePrefix("ws://")}"
        }.trimEnd('/')
        val body = fields.toString().toRequestBody("application/json; charset=utf-8".toMediaType())
        val request = Request.Builder()
            .url("$httpBase$path")
            .post(body)
            .build()

        client.newCall(request).execute().use { response ->
            val payload = runCatching { JSONObject(response.body.string()) }
                .getOrElse { throw Exception("The game server returned an invalid response.") }
            if (!response.isSuccessful) {
                val error = payload.optJSONObject("error")
                throw GameServerException(
                    code = error?.optString("code") ?: "SERVER_ERROR",
                    message = error?.optString("message")
                        ?: "The game server could not process that request.",
                )
            }
            payload
        }
    }

    private fun JSONObject?.toSessionResult(): SessionResult {
        val result = this ?: error("The game server returned no session data.")
        return SessionResult(
            session = GameSession(
                gameId = result.getString("gameId"),
                roomCode = result.getString("roomCode"),
                playerId = result.getString("playerId"),
                sessionToken = result.getString("sessionToken"),
            ),
            snapshot = result.getJSONObject("snapshot").toGameSnapshot(),
        )
    }
}
