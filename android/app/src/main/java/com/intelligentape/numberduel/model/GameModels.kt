package com.intelligentape.numberduel.model

import org.json.JSONArray
import org.json.JSONObject

enum class GameStatus {
    WAITING,
    CHOOSING,
    PLAYING,
    FINISHED;

    companion object {
        fun fromWire(value: String): GameStatus = when (value) {
            "waiting" -> WAITING
            "choosing" -> CHOOSING
            "playing" -> PLAYING
            "finished" -> FINISHED
            else -> error("Unknown game status: $value")
        }
    }
}

data class GameRecord(
    val id: String,
    val roomCode: String,
    val status: GameStatus,
    val hostId: String,
    val currentPlayerId: String?,
    val startingPlayerId: String?,
    val winnerId: String?,
    val round: Int,
    val createdAt: String,
)

data class GamePlayer(
    val gameId: String,
    val playerId: String,
    val displayName: String,
    val seat: Int,
    val ready: Boolean,
    val wantsRematch: Boolean,
)

data class Guess(
    val id: Int,
    val gameId: String,
    val playerId: String,
    val turnNumber: Int,
    val value: String,
    val matchingDigits: Int,
    val exactPositions: Int,
    val createdAt: String,
)

data class RevealedSecret(val playerId: String, val secret: String)

data class GameSnapshot(
    val game: GameRecord,
    val players: List<GamePlayer>,
    val guesses: List<Guess>,
    val mySecret: String?,
    val revealedSecrets: List<RevealedSecret>,
)

data class GameSession(
    val gameId: String,
    val roomCode: String,
    val playerId: String,
    val sessionToken: String,
)

data class SessionResult(
    val session: GameSession,
    val snapshot: GameSnapshot,
)

data class GuessResult(
    val matchingDigits: Int,
    val exactPositions: Int,
    val won: Boolean,
)

fun JSONObject.toGameSnapshot(): GameSnapshot {
    val gameJson = getJSONObject("game")
    return GameSnapshot(
        game = GameRecord(
            id = gameJson.getString("id"),
            roomCode = gameJson.getString("roomCode"),
            status = GameStatus.fromWire(gameJson.getString("status")),
            hostId = gameJson.getString("hostId"),
            currentPlayerId = gameJson.optionalString("currentPlayerId"),
            startingPlayerId = gameJson.optionalString("startingPlayerId"),
            winnerId = gameJson.optionalString("winnerId"),
            round = gameJson.getInt("round"),
            createdAt = gameJson.getString("createdAt"),
        ),
        players = getJSONArray("players").mapObjects { player ->
            GamePlayer(
                gameId = player.getString("gameId"),
                playerId = player.getString("playerId"),
                displayName = player.getString("displayName"),
                seat = player.getInt("seat"),
                ready = player.getBoolean("ready"),
                wantsRematch = player.getBoolean("wantsRematch"),
            )
        },
        guesses = getJSONArray("guesses").mapObjects { guess ->
            Guess(
                id = guess.getInt("id"),
                gameId = guess.getString("gameId"),
                playerId = guess.getString("playerId"),
                turnNumber = guess.getInt("turnNumber"),
                value = guess.getString("value"),
                matchingDigits = guess.getInt("matchingDigits"),
                exactPositions = guess.getInt("exactPositions"),
                createdAt = guess.getString("createdAt"),
            )
        },
        mySecret = optionalString("mySecret"),
        revealedSecrets = getJSONArray("revealedSecrets").mapObjects { secret ->
            RevealedSecret(
                playerId = secret.getString("playerId"),
                secret = secret.getString("secret"),
            )
        },
    )
}

private fun JSONObject.optionalString(key: String): String? =
    if (isNull(key)) null else optString(key).takeIf(String::isNotEmpty)

private fun <T> JSONArray.mapObjects(transform: (JSONObject) -> T): List<T> =
    List(length()) { index -> transform(getJSONObject(index)) }
