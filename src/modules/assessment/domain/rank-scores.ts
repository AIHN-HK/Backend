export type ScoreItem = {
  type: 'R' | 'I' | 'A' | 'S' | 'E' | 'C';
  score: number;
  rank?: number;
};

export function rankScores(scores: ScoreItem[], topCode = ''): ScoreItem[] {
  const priority = (type: ScoreItem['type']) => {
    const index = topCode.indexOf(type);
    return index < 0 ? topCode.length : index;
  };
  const sorted = [...scores].sort(
    (a, b) => b.score - a.score || priority(a.type) - priority(b.type),
  );

  let currentRank = 0;
  let lastScore: number | null = null;

  return sorted.map((item, index) => {
    if (item.score !== lastScore) {
      currentRank = index + 1;
      lastScore = item.score;
    }

    return {
      ...item,
      rank: currentRank,
    };
  });
}
