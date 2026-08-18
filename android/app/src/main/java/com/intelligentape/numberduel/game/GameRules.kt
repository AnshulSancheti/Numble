package com.intelligentape.numberduel.game

data class Score(val matchingDigits: Int, val exactPositions: Int) {
    val won: Boolean get() = exactPositions == 4
}

object GameRules {
    private val numberPattern = Regex("^[1-9]{4}$")

    fun isValidNumber(value: String): Boolean =
        numberPattern.matches(value) && value.toSet().size == 4

    fun score(secret: String, guess: String): Score {
        require(isValidNumber(secret)) { "Secret must contain four unique digits from 1 to 9." }
        require(isValidNumber(guess)) { "Guess must contain four unique digits from 1 to 9." }
        return Score(
            matchingDigits = guess.count(secret::contains),
            exactPositions = guess.indices.count { guess[it] == secret[it] },
        )
    }
}
