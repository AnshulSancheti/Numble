package com.intelligentape.numberduel.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.intelligentape.numberduel.model.GameSession
import kotlinx.coroutines.flow.first

private val Context.numberDuelDataStore by preferencesDataStore(name = "number_duel_session")

class SessionStore(private val context: Context) {
    private object Keys {
        val gameId = stringPreferencesKey("game_id")
        val roomCode = stringPreferencesKey("room_code")
        val playerId = stringPreferencesKey("player_id")
        val sessionToken = stringPreferencesKey("session_token")
    }

    suspend fun read(): GameSession? {
        val values = context.numberDuelDataStore.data.first()
        return GameSession(
            gameId = values[Keys.gameId] ?: return null,
            roomCode = values[Keys.roomCode] ?: return null,
            playerId = values[Keys.playerId] ?: return null,
            sessionToken = values[Keys.sessionToken] ?: return null,
        )
    }

    suspend fun save(session: GameSession) {
        context.numberDuelDataStore.edit { values ->
            values[Keys.gameId] = session.gameId
            values[Keys.roomCode] = session.roomCode
            values[Keys.playerId] = session.playerId
            values[Keys.sessionToken] = session.sessionToken
        }
    }

    suspend fun clear() {
        context.numberDuelDataStore.edit { it.clear() }
    }
}
