package com.intelligentape.numberduel.game

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GameRulesTest {
    @Test
    fun validatesFourUniqueNonZeroDigits() {
        assertTrue(GameRules.isValidNumber("1234"))
        assertFalse(GameRules.isValidNumber("1123"))
        assertFalse(GameRules.isValidNumber("0123"))
        assertFalse(GameRules.isValidNumber("12345"))
    }

    @Test
    fun scoresMatchesWithoutRevealingWhichDigitsMatched() {
        val score = GameRules.score(secret = "1234", guess = "1456")

        assertEquals(2, score.matchingDigits)
        assertEquals(1, score.exactPositions)
        assertFalse(score.won)
    }

    @Test
    fun fourExactPositionsWins() {
        assertTrue(GameRules.score(secret = "9876", guess = "9876").won)
    }
}
