package com.intelligentape.numberduel

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.material3.Surface
import androidx.compose.ui.graphics.Color
import com.intelligentape.numberduel.ui.NumberDuelApp
import com.intelligentape.numberduel.ui.NumberDuelTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            NumberDuelTheme {
                Surface(color = Color(0xFFF4F1E8)) {
                    NumberDuelApp()
                }
            }
        }
    }
}
