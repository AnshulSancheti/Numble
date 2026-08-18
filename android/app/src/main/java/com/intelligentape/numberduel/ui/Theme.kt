package com.intelligentape.numberduel.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val Navy = Color(0xFF101828)
val Canvas = Color(0xFFF4F1E8)
val Gold = Color(0xFFF2C94C)
val Coral = Color(0xFFEF6A5B)
val Green = Color(0xFF1D7A5C)
val Muted = Color(0xFF667085)
val Card = Color(0xFFFFFDF7)
val Border = Color(0xFFD0CABD)

private val NumberDuelColors = lightColorScheme(
    primary = Navy,
    onPrimary = Color.White,
    secondary = Gold,
    onSecondary = Navy,
    tertiary = Coral,
    background = Canvas,
    onBackground = Navy,
    surface = Card,
    onSurface = Navy,
    error = Color(0xFFB42318),
)

@Composable
fun NumberDuelTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = NumberDuelColors,
        typography = MaterialTheme.typography,
        content = content,
    )
}
