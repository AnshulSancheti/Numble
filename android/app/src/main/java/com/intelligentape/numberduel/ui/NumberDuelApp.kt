package com.intelligentape.numberduel.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.intelligentape.numberduel.GameUiState
import com.intelligentape.numberduel.GameViewModel
import com.intelligentape.numberduel.model.GamePlayer
import com.intelligentape.numberduel.model.GameSnapshot
import com.intelligentape.numberduel.model.GameStatus
import java.util.Locale

@Composable
fun NumberDuelApp(viewModel: GameViewModel = viewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    var showRules by rememberSaveable { mutableStateOf(false) }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Canvas)
            .windowInsetsPadding(WindowInsets.safeDrawing),
    ) {
        when {
            state.booting -> LoadingScreen("Restoring your duel…")
            state.snapshot == null && showRules -> RulesScreen(onBack = { showRules = false })
            state.snapshot == null -> HomeScreen(
                state = state,
                onCreate = viewModel::create,
                onJoin = viewModel::join,
                onRules = { showRules = true },
            )
            state.session == null -> LoadingScreen("Loading game…")
            else -> when (state.snapshot!!.game.status) {
                GameStatus.WAITING -> LobbyScreen(state.snapshot!!, viewModel::leave)
                GameStatus.CHOOSING -> SecretScreen(
                    snapshot = state.snapshot!!,
                    playerId = state.session!!.playerId,
                    busy = state.busy,
                    onLock = viewModel::lockSecret,
                    onLeave = viewModel::leave,
                )
                GameStatus.PLAYING -> PlayingScreen(
                    snapshot = state.snapshot!!,
                    playerId = state.session!!.playerId,
                    busy = state.busy,
                    onGuess = viewModel::submitGuess,
                    onRefresh = viewModel::refresh,
                    onLeave = viewModel::leave,
                )
                GameStatus.FINISHED -> ResultScreen(
                    snapshot = state.snapshot!!,
                    playerId = state.session!!.playerId,
                    busy = state.busy,
                    onRematch = viewModel::requestRematch,
                    onLeave = viewModel::leave,
                )
            }
        }

        if (state.reconnecting) {
            StatusBanner(
                text = "Connection interrupted — reconnecting…",
                modifier = Modifier.align(Alignment.TopCenter),
            )
        }
        state.error?.let { message ->
            ErrorBanner(
                message = message,
                onDismiss = viewModel::clearError,
                modifier = Modifier.align(Alignment.BottomCenter),
            )
        }
    }
}

@Composable
private fun HomeScreen(
    state: GameUiState,
    onCreate: (String) -> Unit,
    onJoin: (String, String) -> Unit,
    onRules: () -> Unit,
) {
    var name by rememberSaveable { mutableStateOf("") }
    var roomCode by rememberSaveable { mutableStateOf("") }
    val validName = name.trim().length in 2..20

    ScreenFrame {
        BrandMark()
        Spacer(Modifier.height(22.dp))
        Text(
            "NUMBER DUEL",
            style = MaterialTheme.typography.headlineLarge,
            fontWeight = FontWeight.Black,
            letterSpacing = 1.5.sp,
        )
        Text(
            "Outthink a friend, one digit at a time.",
            color = Muted,
            style = MaterialTheme.typography.bodyLarge,
        )
        Spacer(Modifier.height(28.dp))

        CardBlock {
            Text("Your name", fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = name,
                onValueChange = { name = it.take(20) },
                modifier = Modifier.fillMaxWidth(),
                placeholder = { Text("Player name") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
            )
            Spacer(Modifier.height(16.dp))
            Button(
                onClick = { onCreate(name) },
                enabled = validName && state.configured && !state.busy,
                modifier = Modifier.fillMaxWidth().height(52.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Navy),
            ) {
                if (state.busy) MiniSpinner() else Text("Create a room")
            }
        }

        Spacer(Modifier.height(14.dp))
        Text("OR JOIN A FRIEND", color = Muted, fontWeight = FontWeight.Bold, fontSize = 12.sp)
        Spacer(Modifier.height(10.dp))

        CardBlock {
            OutlinedTextField(
                value = roomCode,
                onValueChange = { value ->
                    roomCode = value.uppercase(Locale.ROOT)
                        .filter { it.isLetterOrDigit() }
                        .take(6)
                },
                modifier = Modifier.fillMaxWidth(),
                placeholder = { Text("Six-character room code") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(
                    capitalization = KeyboardCapitalization.Characters,
                    imeAction = ImeAction.Done,
                ),
            )
            Spacer(Modifier.height(12.dp))
            OutlinedButton(
                onClick = { onJoin(roomCode, name) },
                enabled = validName && roomCode.length == 6 && state.configured && !state.busy,
                modifier = Modifier.fillMaxWidth().height(50.dp),
            ) {
                Text("Join room")
            }
        }

        if (!state.configured) {
            Spacer(Modifier.height(14.dp))
            Notice("This build has no valid game-server URL. See SETUP.md before rebuilding.")
        }
        Spacer(Modifier.height(12.dp))
        TextButton(onClick = onRules, modifier = Modifier.align(Alignment.CenterHorizontally)) {
            Text("How to play")
        }
    }
}

@Composable
private fun RulesScreen(onBack: () -> Unit) {
    ScreenFrame {
        Header("How to play", "A private two-player deduction game", onBack)
        Spacer(Modifier.height(20.dp))
        listOf(
            "1" to "Create a room and share its six-character code with one friend.",
            "2" to "Each player secretly locks four unique digits from 1 to 9.",
            "3" to "Take turns guessing the other player's number.",
            "4" to "Each clue gives total matching digits and exact positions — never which digits matched.",
            "5" to "The first player to place all four digits exactly wins.",
        ).forEach { (number, rule) ->
            Row(
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.Top,
                modifier = Modifier.padding(vertical = 8.dp),
            ) {
                Surface(shape = RoundedCornerShape(99.dp), color = Gold) {
                    Text(
                        number,
                        fontWeight = FontWeight.Black,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.size(30.dp).padding(top = 5.dp),
                    )
                }
                Text(rule, modifier = Modifier.weight(1f), lineHeight = 22.sp)
            }
        }
        Spacer(Modifier.height(16.dp))
        Notice("Only the game server sees both secrets. Your opponent receives only the score.")
    }
}

@Composable
private fun LobbyScreen(snapshot: GameSnapshot, onLeave: () -> Unit) {
    val context = LocalContext.current
    ScreenFrame {
        Header("Room ready", "Waiting for player two", onLeave)
        Spacer(Modifier.height(28.dp))
        Text("SHARE THIS CODE", color = Muted, fontSize = 12.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(8.dp))
        Surface(
            shape = RoundedCornerShape(18.dp),
            color = Navy,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(
                snapshot.game.roomCode,
                color = Gold,
                fontSize = 38.sp,
                fontWeight = FontWeight.Black,
                letterSpacing = 6.sp,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(24.dp),
            )
        }
        Spacer(Modifier.height(12.dp))
        OutlinedButton(
            onClick = { copyRoomCode(context, snapshot.game.roomCode) },
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text("Copy room code")
        }
        Spacer(Modifier.height(28.dp))
        CardBlock {
            Text("Players", fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(12.dp))
            snapshot.players.forEach { player ->
                PlayerRow(player, if (player.seat == 1) "Host" else "Joined")
            }
            if (snapshot.players.size == 1) {
                PlayerRow(null, "Waiting…")
            }
        }
        Spacer(Modifier.height(18.dp))
        Row(
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
            Text("The game starts when your friend joins.", color = Muted)
        }
    }
}

@Composable
private fun SecretScreen(
    snapshot: GameSnapshot,
    playerId: String,
    busy: Boolean,
    onLock: (String) -> Unit,
    onLeave: () -> Unit,
) {
    val me = snapshot.players.first { it.playerId == playerId }
    ScreenFrame {
        Header("Choose your secret", "Round ${snapshot.game.round}", onLeave)
        Spacer(Modifier.height(18.dp))
        if (me.ready) {
            CardBlock {
                Text("Secret locked", fontWeight = FontWeight.Black, fontSize = 22.sp)
                Spacer(Modifier.height(8.dp))
                Text("Your number: ${snapshot.mySecret?.toList()?.joinToString("  ") ?: "••••"}")
                Spacer(Modifier.height(12.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
                    Text("Waiting for your opponent…", color = Muted)
                }
            }
        } else {
            Text(
                "Pick four different digits. Zero is not used.",
                color = Muted,
                style = MaterialTheme.typography.bodyLarge,
            )
            Spacer(Modifier.height(18.dp))
            NumberPad(
                actionLabel = "Lock secret",
                busy = busy,
                onSubmit = onLock,
            )
            Spacer(Modifier.height(16.dp))
            Notice("Your secret is sent only to the game server and is revealed after the round.")
        }
    }
}

@Composable
private fun PlayingScreen(
    snapshot: GameSnapshot,
    playerId: String,
    busy: Boolean,
    onGuess: (String) -> Unit,
    onRefresh: () -> Unit,
    onLeave: () -> Unit,
) {
    val myTurn = snapshot.game.currentPlayerId == playerId
    val opponent = snapshot.players.first { it.playerId != playerId }
    ScreenFrame {
        Header("Round ${snapshot.game.round}", "vs ${opponent.displayName}", onLeave)
        Spacer(Modifier.height(14.dp))
        Surface(
            color = if (myTurn) Gold else Navy,
            shape = RoundedCornerShape(14.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(
                if (myTurn) "YOUR TURN" else "${opponent.displayName.uppercase(Locale.ROOT)} IS THINKING",
                color = if (myTurn) Navy else Color.White,
                fontWeight = FontWeight.Black,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(14.dp),
            )
        }
        Spacer(Modifier.height(18.dp))
        if (myTurn) {
            Text("Guess their four digits", fontWeight = FontWeight.Bold, fontSize = 19.sp)
            Spacer(Modifier.height(12.dp))
            NumberPad(actionLabel = "Submit guess", busy = busy, onSubmit = onGuess)
        } else {
            Text(
                "Your secret is ${snapshot.mySecret?.toList()?.joinToString("  ") ?: "locked"}",
                color = Muted,
                modifier = Modifier.align(Alignment.CenterHorizontally),
            )
            Spacer(Modifier.height(12.dp))
            OutlinedButton(onClick = onRefresh, enabled = !busy, modifier = Modifier.fillMaxWidth()) {
                Text("Refresh game")
            }
        }
        Spacer(Modifier.height(26.dp))
        Text("Guess history", fontWeight = FontWeight.Black, fontSize = 19.sp)
        Spacer(Modifier.height(8.dp))
        if (snapshot.guesses.isEmpty()) {
            Text("No guesses yet.", color = Muted)
        } else {
            snapshot.guesses.asReversed().forEach { guess ->
                val player = snapshot.players.first { it.playerId == guess.playerId }
                GuessRow(
                    turn = guess.turnNumber,
                    playerName = if (player.playerId == playerId) "You" else player.displayName,
                    value = guess.value,
                    matching = guess.matchingDigits,
                    exact = guess.exactPositions,
                )
            }
        }
    }
}

@Composable
private fun ResultScreen(
    snapshot: GameSnapshot,
    playerId: String,
    busy: Boolean,
    onRematch: () -> Unit,
    onLeave: () -> Unit,
) {
    val won = snapshot.game.winnerId == playerId
    val me = snapshot.players.first { it.playerId == playerId }
    val opponent = snapshot.players.first { it.playerId != playerId }
    ScreenFrame {
        Header("Round complete", "${snapshot.guesses.size} total guesses", onLeave)
        Spacer(Modifier.height(22.dp))
        Text(
            if (won) "YOU CRACKED IT" else "${opponent.displayName.uppercase(Locale.ROOT)} WON",
            color = if (won) Green else Coral,
            fontWeight = FontWeight.Black,
            fontSize = 30.sp,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(Modifier.height(18.dp))
        CardBlock {
            Text("Revealed secrets", fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(12.dp))
            snapshot.players.forEach { player ->
                val secret = snapshot.revealedSecrets.firstOrNull {
                    it.playerId == player.playerId
                }?.secret ?: "••••"
                Row(
                    modifier = Modifier.fillMaxWidth().padding(vertical = 7.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(if (player.playerId == playerId) "${me.displayName} (you)" else player.displayName)
                    Text(secret, fontWeight = FontWeight.Black, letterSpacing = 3.sp)
                }
            }
        }
        Spacer(Modifier.height(18.dp))
        Button(
            onClick = onRematch,
            enabled = !busy && !me.wantsRematch,
            modifier = Modifier.fillMaxWidth().height(52.dp),
            colors = ButtonDefaults.buttonColors(containerColor = Navy),
        ) {
            if (busy) MiniSpinner() else Text(if (me.wantsRematch) "Waiting for opponent…" else "Request rematch")
        }
        Spacer(Modifier.height(8.dp))
        if (opponent.wantsRematch && !me.wantsRematch) {
            Notice("${opponent.displayName} wants a rematch.")
        }
        TextButton(onClick = onLeave, modifier = Modifier.align(Alignment.CenterHorizontally)) {
            Text("Leave room")
        }
    }
}

@Composable
private fun NumberPad(
    actionLabel: String,
    busy: Boolean,
    onSubmit: (String) -> Unit,
) {
    var value by remember { mutableStateOf("") }
    DigitDisplay(value)
    Spacer(Modifier.height(14.dp))
    listOf(listOf('1', '2', '3'), listOf('4', '5', '6'), listOf('7', '8', '9')).forEach { row ->
        Row(
            modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            row.forEach { digit ->
                OutlinedButton(
                    onClick = { if (digit !in value && value.length < 4) value += digit },
                    enabled = digit !in value && !busy,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.weight(1f).height(54.dp),
                ) {
                    Text(digit.toString(), fontSize = 20.sp, fontWeight = FontWeight.Bold)
                }
            }
        }
    }
    Row(
        modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        OutlinedButton(
            onClick = { value = "" },
            enabled = value.isNotEmpty() && !busy,
            modifier = Modifier.weight(1f).height(50.dp),
        ) {
            Text("Clear")
        }
        OutlinedButton(
            onClick = { value = value.dropLast(1) },
            enabled = value.isNotEmpty() && !busy,
            modifier = Modifier.weight(1f).height(50.dp),
        ) {
            Text("Delete")
        }
    }
    Spacer(Modifier.height(10.dp))
    Button(
        onClick = {
            val submitted = value
            value = ""
            onSubmit(submitted)
        },
        enabled = value.length == 4 && !busy,
        modifier = Modifier.fillMaxWidth().height(52.dp),
        colors = ButtonDefaults.buttonColors(containerColor = Navy),
    ) {
        if (busy) MiniSpinner() else Text(actionLabel)
    }
}

@Composable
private fun DigitDisplay(value: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally),
    ) {
        repeat(4) { index ->
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = if (index < value.length) Gold else Card,
                modifier = Modifier
                    .size(58.dp)
                    .border(1.dp, Border, RoundedCornerShape(12.dp)),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Text(
                        value.getOrNull(index)?.toString() ?: "—",
                        fontWeight = FontWeight.Black,
                        fontSize = 25.sp,
                        color = if (index < value.length) Navy else Border,
                    )
                }
            }
        }
    }
}

@Composable
private fun GuessRow(
    turn: Int,
    playerName: String,
    value: String,
    matching: Int,
    exact: Int,
) {
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = Card,
        modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
    ) {
        Column(Modifier.padding(14.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("#$turn · $playerName", color = Muted, fontSize = 13.sp)
                Text(value, fontWeight = FontWeight.Black, letterSpacing = 3.sp)
            }
            Spacer(Modifier.height(7.dp))
            Text("$matching matching digits  ·  $exact exact positions", fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
private fun PlayerRow(player: GamePlayer?, status: String) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(player?.displayName ?: "Player two", fontWeight = FontWeight.Bold)
        Text(status, color = if (player == null) Muted else Green, fontSize = 13.sp)
    }
    HorizontalDivider(color = Border.copy(alpha = 0.6f))
}

@Composable
private fun Header(title: String, subtitle: String, onLeave: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, fontWeight = FontWeight.Black, fontSize = 26.sp)
            Text(subtitle, color = Muted)
        }
        TextButton(onClick = onLeave) { Text("Leave") }
    }
}

@Composable
private fun ScreenFrame(content: @Composable ColumnScope.() -> Unit) {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        Column(
            modifier = Modifier
                .widthIn(max = 620.dp)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 24.dp),
            content = content,
        )
    }
}

@Composable
private fun CardBlock(content: @Composable ColumnScope.() -> Unit) {
    Surface(
        color = Card,
        shape = RoundedCornerShape(18.dp),
        shadowElevation = 1.dp,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(18.dp), content = content)
    }
}

@Composable
private fun Notice(text: String) {
    Text(
        text,
        color = Navy,
        lineHeight = 20.sp,
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(Gold.copy(alpha = 0.25f))
            .padding(13.dp),
    )
}

@Composable
private fun BrandMark() {
    Column(
        modifier = Modifier
            .size(72.dp)
            .clip(RoundedCornerShape(18.dp))
            .background(Navy)
            .padding(13.dp),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        repeat(2) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Box(Modifier.size(18.dp).background(Gold, RoundedCornerShape(4.dp)))
                Box(Modifier.size(18.dp).background(Gold, RoundedCornerShape(4.dp)))
            }
        }
    }
}

@Composable
private fun LoadingScreen(message: String) {
    Column(
        modifier = Modifier.fillMaxSize(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        CircularProgressIndicator(color = Navy)
        Spacer(Modifier.height(14.dp))
        Text(message, color = Muted)
    }
}

@Composable
private fun MiniSpinner() {
    CircularProgressIndicator(
        color = Color.White,
        strokeWidth = 2.dp,
        modifier = Modifier.size(20.dp),
    )
}

@Composable
private fun StatusBanner(text: String, modifier: Modifier = Modifier) {
    Surface(
        color = Navy,
        shape = RoundedCornerShape(0.dp, 0.dp, 12.dp, 12.dp),
        shadowElevation = 4.dp,
        modifier = modifier.widthIn(max = 620.dp).fillMaxWidth(),
    ) {
        Text(text, color = Color.White, textAlign = TextAlign.Center, modifier = Modifier.padding(10.dp))
    }
}

@Composable
private fun ErrorBanner(message: String, onDismiss: () -> Unit, modifier: Modifier = Modifier) {
    Surface(
        color = Color(0xFFFFE4E0),
        shape = RoundedCornerShape(14.dp),
        shadowElevation = 5.dp,
        modifier = modifier.padding(16.dp).widthIn(max = 588.dp).fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(start = 14.dp, top = 8.dp, bottom = 8.dp, end = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(message, color = Color(0xFF8A1C13), modifier = Modifier.weight(1f))
            TextButton(onClick = onDismiss) { Text("Dismiss") }
        }
    }
}

private fun copyRoomCode(context: Context, roomCode: String) {
    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
    clipboard.setPrimaryClip(ClipData.newPlainText("Number Duel room", roomCode))
    Toast.makeText(context, "Room code copied", Toast.LENGTH_SHORT).show()
}
