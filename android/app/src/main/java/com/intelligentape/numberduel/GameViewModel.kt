package com.intelligentape.numberduel

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.intelligentape.numberduel.data.GameServerException
import com.intelligentape.numberduel.data.GameSocketClient
import com.intelligentape.numberduel.data.SessionStore
import com.intelligentape.numberduel.game.GameRules
import com.intelligentape.numberduel.model.GameSession
import com.intelligentape.numberduel.model.GameSnapshot
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class GameUiState(
    val configured: Boolean = BuildConfig.GAME_SERVER_URL.matches(Regex("^wss?://.+")),
    val booting: Boolean = true,
    val busy: Boolean = false,
    val reconnecting: Boolean = false,
    val session: GameSession? = null,
    val snapshot: GameSnapshot? = null,
    val error: String? = null,
)

class GameViewModel(application: Application) : AndroidViewModel(application) {
    private val sessionStore = SessionStore(application)
    private val mutableState = MutableStateFlow(GameUiState())
    val state: StateFlow<GameUiState> = mutableState.asStateFlow()
    private var reconnectJob: Job? = null

    private val socketClient = GameSocketClient(
        serverUrl = BuildConfig.GAME_SERVER_URL,
        listener = object : GameSocketClient.Listener {
            override fun onSnapshot(snapshot: GameSnapshot) {
                mutableState.update { current ->
                    if (current.session?.gameId == snapshot.game.id) {
                        current.copy(snapshot = snapshot, reconnecting = false)
                    } else {
                        current
                    }
                }
            }

            override fun onSessionEnded(message: String) {
                endLocalSession(message)
            }

            override fun onDisconnected() {
                if (mutableState.value.session != null) scheduleReconnect()
            }
        },
    )

    init {
        restoreSession()
    }

    fun create(displayName: String) = runBusy {
        val result = socketClient.create(displayName.trim())
        sessionStore.save(result.session)
        mutableState.update {
            it.copy(session = result.session, snapshot = result.snapshot, error = null)
        }
        val snapshot = socketClient.resumeSession(result.session)
        mutableState.update { it.copy(snapshot = snapshot) }
    }

    fun join(roomCode: String, displayName: String) = runBusy {
        val result = socketClient.join(roomCode, displayName.trim())
        sessionStore.save(result.session)
        mutableState.update {
            it.copy(session = result.session, snapshot = result.snapshot, error = null)
        }
        val snapshot = socketClient.resumeSession(result.session)
        mutableState.update { it.copy(snapshot = snapshot) }
    }

    fun lockSecret(secret: String) {
        if (!GameRules.isValidNumber(secret)) {
            setError("Use four unique digits from 1 to 9.")
            return
        }
        val gameId = mutableState.value.session?.gameId ?: return
        runBusy { socketClient.setSecret(gameId, secret) }
    }

    fun submitGuess(guess: String) {
        if (!GameRules.isValidNumber(guess)) {
            setError("Use four unique digits from 1 to 9.")
            return
        }
        val gameId = mutableState.value.session?.gameId ?: return
        runBusy { socketClient.submitGuess(gameId, guess) }
    }

    fun requestRematch() {
        val gameId = mutableState.value.session?.gameId ?: return
        runBusy { socketClient.requestRematch(gameId) }
    }

    fun refresh() {
        val gameId = mutableState.value.session?.gameId ?: return
        runBusy {
            val snapshot = socketClient.snapshot(gameId)
            mutableState.update { it.copy(snapshot = snapshot) }
        }
    }

    fun leave() {
        val gameId = mutableState.value.session?.gameId
        reconnectJob?.cancel()
        mutableState.value = GameUiState(booting = false)
        viewModelScope.launch {
            sessionStore.clear()
            if (gameId != null) runCatching { socketClient.leave(gameId) }
            socketClient.disconnect()
        }
    }

    fun clearError() {
        mutableState.update { it.copy(error = null) }
    }

    override fun onCleared() {
        socketClient.close()
        super.onCleared()
    }

    private fun restoreSession() {
        viewModelScope.launch {
            val session = sessionStore.read()
            if (session == null || !mutableState.value.configured) {
                mutableState.update { it.copy(booting = false) }
                return@launch
            }

            mutableState.update { it.copy(session = session) }
            try {
                val snapshot = socketClient.resumeSession(session)
                mutableState.update {
                    it.copy(booting = false, reconnecting = false, snapshot = snapshot)
                }
            } catch (error: Exception) {
                if (error.isTerminalSessionError()) {
                    sessionStore.clear()
                    mutableState.value = GameUiState(
                        booting = false,
                        error = error.userMessage(),
                    )
                } else {
                    mutableState.update {
                        it.copy(booting = false, reconnecting = true, error = error.userMessage())
                    }
                    scheduleReconnect()
                }
            }
        }
    }

    private fun runBusy(operation: suspend () -> Unit) {
        if (mutableState.value.busy) return
        viewModelScope.launch {
            mutableState.update { it.copy(busy = true, error = null) }
            try {
                operation()
            } catch (error: Exception) {
                mutableState.update { it.copy(error = error.userMessage()) }
                if (error.isTerminalSessionError()) {
                    endLocalSession(error.userMessage())
                } else if (mutableState.value.session != null) {
                    scheduleReconnect()
                }
            } finally {
                mutableState.update { it.copy(busy = false) }
            }
        }
    }

    private fun scheduleReconnect() {
        if (reconnectJob?.isActive == true) return
        reconnectJob = viewModelScope.launch {
            mutableState.update { it.copy(reconnecting = true) }
            var delayMillis = 1_000L
            while (true) {
                val session = mutableState.value.session ?: return@launch
                delay(delayMillis)
                try {
                    val snapshot = socketClient.resumeSession(session)
                    mutableState.update {
                        it.copy(snapshot = snapshot, reconnecting = false, error = null)
                    }
                    return@launch
                } catch (error: Exception) {
                    if (error.isTerminalSessionError()) {
                        sessionStore.clear()
                        mutableState.value = GameUiState(
                            booting = false,
                            error = error.userMessage(),
                        )
                        return@launch
                    }
                    delayMillis = (delayMillis * 2).coerceAtMost(10_000L)
                }
            }
        }
    }

    private fun endLocalSession(message: String) {
        reconnectJob?.cancel()
        viewModelScope.launch { sessionStore.clear() }
        mutableState.value = GameUiState(booting = false, error = message)
    }

    private fun setError(message: String) {
        mutableState.update { it.copy(error = message) }
    }
}

private fun Exception.isTerminalSessionError(): Boolean =
    this is GameServerException && code in setOf("ROOM_NOT_FOUND", "INVALID_SESSION")

private fun Exception.userMessage(): String =
    message?.takeIf(String::isNotBlank) ?: "Something went wrong. Please try again."
