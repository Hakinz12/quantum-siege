import { useCallback, useEffect, useState } from "react";
import { stopMusic, syncMusic } from "./audio/music";
import { loadMuted, unlock } from "./audio/synth";
import { GameOver } from "./ui/screens/GameOver";
import { Menu, randomSeed } from "./ui/screens/Menu";
import { Play } from "./ui/screens/Play";
import { Leaderboard } from "./ui/screens/Leaderboard";
import type { Lesson } from "./ui/hooks/useRunLoop";
import type { RunSummary } from "./siege/types";

type Screen =
  | { name: "menu" }
  | { name: "play"; seed: number; daily: boolean; n: number }
  | { name: "over"; run: RunSummary; lesson: Lesson; daily: boolean }
  | { name: "leaderboard" };

export function App() {
  const [screen, setScreen] = useState<Screen>({ name: "menu" });
  useEffect(() => {
    loadMuted();
    const startMusic = (): void => {
      unlock();
      syncMusic({ on: true, tension: 0, dark: false });
    };
    window.addEventListener("pointerdown", startMusic);
    window.addEventListener("keydown", startMusic);
    return () => {
      window.removeEventListener("pointerdown", startMusic);
      window.removeEventListener("keydown", startMusic);
      stopMusic();
    };
  }, []);
  useEffect(() => {
    if (screen.name !== "play") syncMusic({ on: true, tension: 0, dark: false });
  }, [screen.name]);

  const toMenu = useCallback(() => setScreen({ name: "menu" }), []);
  const toLeaderboard = useCallback(() => setScreen({ name: "leaderboard" }), []);
  const play = useCallback(
    (seed: number, daily: boolean) =>
      setScreen((current) => ({ name: "play", seed, daily, n: (current.name === "play" ? current.n : 0) + 1 })),
    [],
  );
  switch (screen.name) {
    case "menu":
      return <Menu onPlay={play} onLeaderboard={toLeaderboard} />;
    case "leaderboard":
      return <Leaderboard onBack={toMenu} />;
    case "play":
      return (
        <Play
          key={screen.n}
          seed={screen.seed}
          daily={screen.daily}
          onQuit={toMenu}
          onOver={(run, lesson) => setScreen({ name: "over", run, lesson, daily: screen.daily })}
        />
      );
    case "over":
      return (
        <GameOver
          run={screen.run}
          lesson={screen.lesson}
          daily={screen.daily}
          onAgain={() => play(screen.daily ? screen.run.seed : randomSeed(), screen.daily)}
          onMenu={toMenu}
        />
      );
  }
}
