import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ErrorBanner, LoadingScreen } from './src/components/ui';
import { useGame } from './src/hooks/useGame';
import { GameScreen } from './src/screens/GameScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { HowToPlayScreen } from './src/screens/HowToPlayScreen';
import { LobbyScreen } from './src/screens/LobbyScreen';
import { ResultScreen } from './src/screens/ResultScreen';
import { SecretScreen } from './src/screens/SecretScreen';
import { colors } from './src/theme';

export default function App() {
  const game = useGame();
  const [showRules, setShowRules] = useState(false);

  useEffect(() => {
    if (game.snapshot) setShowRules(false);
  }, [game.snapshot]);

  if (game.booting) {
    return (
      <SafeAreaProvider>
        <LoadingScreen />
        <StatusBar style="dark" />
      </SafeAreaProvider>
    );
  }

  let content;

  if (showRules && !game.snapshot) {
    content = <HowToPlayScreen onBack={() => setShowRules(false)} />;
  } else if (!game.snapshot) {
    content = (
      <HomeScreen
        busy={game.busy}
        configured={game.configured}
        onCreate={game.create}
        onHowToPlay={() => setShowRules(true)}
        onJoin={game.join}
      />
    );
  } else if (!game.userId) {
    content = <LoadingScreen />;
  } else {
    switch (game.snapshot.game.status) {
      case 'waiting':
        content = <LobbyScreen onLeave={() => void game.leave()} snapshot={game.snapshot} />;
        break;
      case 'choosing':
        content = (
          <SecretScreen
            busy={game.busy}
            onLeave={() => void game.leave()}
            onLock={game.lockSecret}
            snapshot={game.snapshot}
            userId={game.userId}
          />
        );
        break;
      case 'playing':
        content = (
          <GameScreen
            busy={game.busy}
            onGuess={game.guess}
            onLeave={() => void game.leave()}
            snapshot={game.snapshot}
            userId={game.userId}
          />
        );
        break;
      case 'finished':
        content = (
          <ResultScreen
            busy={game.busy}
            onLeave={() => void game.leave()}
            onRematch={game.rematch}
            snapshot={game.snapshot}
            userId={game.userId}
          />
        );
        break;
    }
  }

  return (
    <SafeAreaProvider>
      <View style={styles.container}>
        {content}
        {game.error ? (
          <View style={styles.errorToast}>
            <ErrorBanner message={game.error} onDismiss={game.clearError} />
          </View>
        ) : null}
        <StatusBar style="dark" />
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  errorToast: {
    position: 'absolute',
    top: 64,
    left: 16,
    right: 16,
    maxWidth: 588,
    alignSelf: 'center',
    zIndex: 20,
  },
});
