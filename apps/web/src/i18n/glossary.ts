import type { Locale } from './translations';

export type ConceptId =
  | 'chiSquare'
  | 'zScore'
  | 'expectedFreq'
  | 'currentDelay'
  | 'meanGap'
  | 'variance'
  | 'frame'
  | 'repeats'
  | 'primes'
  | 'fibonacci'
  | 'consecutive'
  | 'pairs'
  | 'score'
  | 'ewma'
  | 'overdueModel'
  | 'markov'
  | 'ensemble'
  | 'temperature'
  | 'backtest'
  | 'betsBacktest'
  | 'medianPrize'
  | 'winRate'
  | 'oddEven'
  | 'sum'
  | 'factorBars'
  | 'reasonHot'
  | 'reasonCold'
  | 'reasonOverdue'
  | 'reasonMarkov'
  | 'reasonBalanced'
  | 'logScale'
  | 'completeBet'
  | 'coverage'
  | 'accumulated'
  | 'analysisWindow'
  | 'recent20'
  | 'maxGap'
  | 'totalPaid'
  | 'avgWinners'
  | 'historyWinners'
  | 'historyPrizes'
  | 'multiBet';

export interface GlossaryEntry {
  icon: string;
  title: string;
  summary: string;
  example?: string;
}

export const GLOSSARY: Record<Locale, Record<ConceptId, GlossaryEntry>> = {
  'pt-BR': {
    chiSquare: {
      icon: '⚖️',
      title: 'Teste de uniformidade (χ² / Qui-quadrado)',
      summary:
        'Verifica se todas as dezenas estão saindo com a mesma chance ao longo do tempo, ou se há alguma diferença suspeita. Usamos a correção de população finita porque as bolas são sorteadas sem reposição.',
      example:
        'Se p ≥ 0,05, os resultados parecem completamente justos e aleatórios. Se p < 0,05, há um desvio estatístico (geralmente normal em janelas pequenas).',
    },
    zScore: {
      icon: '🌡️',
      title: 'Z-Score (Quente / Fria)',
      summary:
        'Mede quantos desvios-padrão uma dezena está acima ou abaixo da média esperada. Valores próximos de 0 indicam comportamento normal.',
      example:
        'Z ≥ +1,0 marca a dezena como "Quente" (saiu mais vezes que o esperado). Z ≤ -1,0 marca como "Fria" (saiu menos que o esperado).',
    },
    expectedFreq: {
      icon: '🎯',
      title: 'Frequência esperada',
      summary:
        'É a porcentagem de sorteios em que qualquer dezena deveria aparecer, em média, se tudo for perfeitamente aleatório.',
      example:
        'Lotofácil: 15 ÷ 25 = 60%. Lotomania: 20 ÷ 100 = 20%. Mega-Sena: 6 ÷ 60 = 10%.',
    },
    currentDelay: {
      icon: '⏳',
      title: 'Atraso atual',
      summary:
        'Quantos concursos seguidos se passaram desde a última vez que essa dezena foi sorteada. Atraso 0 significa que ela saiu no último concurso.',
      example:
        'Atenção: uma dezena atrasada não fica "obrigada" a sair no próximo sorteio (Falácia do Apostador).',
    },
    meanGap: {
      icon: '📏',
      title: 'Atraso médio (Gap médio)',
      summary:
        'Em média, quantos concursos uma dezena costuma ficar sem aparecer entre dois sorteios seguidos em que ela sai.',
      example:
        'A razão (ratio) compara o atraso atual com esse atraso médio: 2,0x significa que ela está há o dobro do tempo normal sem sair.',
    },
    variance: {
      icon: '📐',
      title: 'Variância média das dezenas',
      summary:
        'Mede o quanto os números sorteados ficam espalhados ao longo do volante. Valores baixos indicam dezenas agrupadas; valores altos indicam dezenas bem distribuídas.',
    },
    frame: {
      icon: '🖼️',
      title: 'Moldura vs Miolo',
      summary:
        'Divide o volante oficial em duas regiões: a Moldura são os números das bordas (primeira/última linha e coluna), e o Miolo são os números internos.',
      example:
        'Lotofácil (5×5): 16 na moldura. Mega-Sena (6×10): 28 na moldura. Lotomania (10×10): 36 na moldura.',
    },
    repeats: {
      icon: '🔁',
      title: 'Repetidas do concurso anterior',
      summary:
        'Quantas dezenas do sorteio atual também apareceram no concurso imediatamente anterior. Só é calculado quando não há lacunas entre concursos.',
      example:
        'Na Lotofácil, por sair 15 de 25 bolas, é muito comum repetir cerca de 9 dezenas por puro acaso.',
    },
    primes: {
      icon: '💎',
      title: 'Números primos',
      summary:
        'Números divisíveis apenas por 1 e por eles mesmos (2, 3, 5, 7, 11, 13, 17, 19, 23...). Usados apenas como filtro estrutural para variar combinações.',
    },
    fibonacci: {
      icon: '🐚',
      title: 'Sequência de Fibonacci',
      summary:
        'Números em que cada termo é a soma dos dois anteriores (1, 2, 3, 5, 8, 13, 21, 34, 55, 89).',
    },
    consecutive: {
      icon: '🔗',
      title: 'Maior sequência consecutiva',
      summary:
        'Tamanho do maior grupo de números vizinhos sorteados juntos no mesmo concurso.',
      example:
        'Se saírem 04, 05, 06 e 07 juntos, a maior sequência consecutiva desse sorteio é 4.',
    },
    pairs: {
      icon: '🤝',
      title: 'Pares mais frequentes',
      summary:
        'Duplas de dezenas que mais vezes saíram juntas no mesmo concurso dentro da janela analisada.',
      example:
        'Na Lotofácil, como 15 bolas saem por sorteio, cada par tem ~35% de chance de sair junto por acaso.',
    },
    score: {
      icon: '🏅',
      title: 'Score (Pontuação 0–100)',
      summary:
        'Uma nota relativa que resume os sinais estatísticos históricos do modelo selecionado. 100 é a dezena mais bem pontuada e 0 é a menos pontuada.',
      example:
        'Não é uma chance real de acerto! Em loterias justas, toda dezena continua tendo a mesma probabilidade matemática no próximo sorteio.',
    },
    ewma: {
      icon: '🔥',
      title: 'Frequência Recente (EWMA)',
      summary:
        'Média móvel com peso exponencial: dá mais importância aos concursos mais recentes e reduz gradualmente o peso dos sorteios antigos.',
      example:
        'Dezenas que apareceram bastante nas últimas semanas ganham nota vermelha mais alta.',
    },
    overdueModel: {
      icon: '⏱️',
      title: 'Modelo de Atraso / Gap',
      summary:
        'Pontua cada dezena comparando seu atraso atual com seu intervalo médio histórico (com suavização bayesiana para evitar distorções quando a média é 0).',
      example:
        'Dezenas há muito tempo sem sair recebem barra laranja mais cheia.',
    },
    markov: {
      icon: '🔄',
      title: 'Afinidade de Markov',
      summary:
        'Observa o histórico para medir quais dezenas mais costumam aparecer no sorteio seguinte depois que as dezenas do último concurso saíram.',
      example:
        'Usa suavização de Laplace para evitar que poucas ocorrências gerem notas exageradas.',
    },
    ensemble: {
      icon: '🎛️',
      title: 'Ensemble (Modelo Combinado)',
      summary:
        'Combina as notas de Frequência Recente, Atraso e Markov usando os pesos que você ajusta nos controles deslizantes.',
    },
    temperature: {
      icon: '🎲',
      title: 'Exploração (Temperatura)',
      summary:
        'Controla o quanto o gerador prioriza as dezenas de maior Score versus explorar combinações mais variadas.',
      example:
        'Valores baixos (~0,5) deixam o sorteio quase uniforme; valores altos (~2,5+) concentram mais apostas nas dezenas do topo do ranking.',
    },
    backtest: {
      icon: '⏪',
      title: 'Backtest Walk-Forward (sem vazamento futuro)',
      summary:
        'Testa o modelo de forma honesta no passado: para tentar pontuar o concurso #N, o algoritmo só pode enxergar os sorteios anteriores (#1 até #N−1), nunca o futuro.',
      example:
        'Comparamos sempre com escolhas aleatórias uniformes. Se um modelo não bate consistentemente o aleatório, é prova prática de que os sorteios são independentes.',
    },
    betsBacktest: {
      icon: '🎟️',
      title: 'Backtest de Jogos Gerados',
      summary:
        'Confere exatamente os jogos que você gerou acima contra os últimos concursos, comparando o desempenho com a mesma quantidade de jogos escolhidos ao acaso.',
    },
    medianPrize: {
      icon: '💰',
      title: 'Prêmio médio vs Mediana',
      summary:
        'A média soma todos os prêmios pagos e divide pela quantidade de sorteios premiados. A mediana é o valor "do meio" quando os prêmios são ordenados.',
      example:
        'Como sorteios especiais (ex.: Mega da Virada) puxam a média muito para cima, a mediana costuma mostrar melhor um prêmio "típico".',
    },
    winRate: {
      icon: '📈',
      title: 'Taxa de concursos com ganhador',
      summary:
        'Porcentagem de concursos da janela analisada em que ao menos uma aposta levou prêmio nessa faixa. Concursos acumulados (R$ 0) não entram na média paga.',
    },
    oddEven: {
      icon: '🔢',
      title: 'Distribuição de Ímpares',
      summary:
        'Mostra quantos números ímpares costumam aparecer juntos em cada sorteio (o restante são pares).',
      example:
        'Por matemática combinatória, os sorteios tendem a se concentrar perto do meio (ex.: 7–8 ímpares na Lotofácil, 3 ímpares na Mega-Sena).',
    },
    sum: {
      icon: '🔔',
      title: 'Distribuição da Soma',
      summary:
        'Soma todas as dezenas sorteadas de cada concurso e agrupa em faixas. Pelo Teorema Central do Limite, o gráfico tende a formar uma curva em sino.',
    },
    factorBars: {
      icon: '📊',
      title: 'Barras dos 3 fatores (0–100)',
      summary:
        'Mostram de onde vem a nota de cada dezena: 🔴 Vermelho = Frequência recente (EWMA), 🟠 Laranja = Atraso/Gap suavizado, 🔵 Azul = Afinidade de Markov.',
      example:
        'Passe o mouse sobre as barras de qualquer linha para ver os valores exatos daquela dezena.',
    },
    reasonHot: {
      icon: '🔥',
      title: 'Quente recente',
      summary:
        'Indica que a nota de Frequência Recente (EWMA) desta dezena está ≥ 70 — ela apareceu com mais frequência nos últimos sorteios.',
    },
    reasonCold: {
      icon: '🧊',
      title: 'Fria recente',
      summary:
        'Indica que a nota de Frequência Recente (EWMA) desta dezena está ≤ 30 — ela apareceu pouco nos últimos sorteios.',
    },
    reasonOverdue: {
      icon: '⏳',
      title: 'Atraso acima da média',
      summary:
        'O atraso atual desta dezena está pelo menos 25% acima do intervalo médio dela (ratio ≥ 1,25x).',
    },
    reasonMarkov: {
      icon: '🔵',
      title: 'Forte afinidade Markov',
      summary:
        'A nota de transição condicional de Markov desta dezena está ≥ 70 dado o resultado do último concurso.',
    },
    reasonBalanced: {
      icon: '⚖️',
      title: 'Sinal equilibrado',
      summary:
        'Nenhum dos 3 fatores atingiu um extremo de destaque; a dezena apresenta valores próximos da média em todos os critérios.',
    },
    logScale: {
      icon: '📉',
      title: 'Escala Logarítmica (Log)',
      summary:
        'Comprime valores muito grandes para que faixas pequenas (ex.: Quadra de R$ 700) e gigantes (ex.: Sena de R$ 100 milhões) fiquem visíveis lado a lado no mesmo gráfico.',
    },
    completeBet: {
      icon: '✅',
      title: 'Regra de aposta completa',
      summary:
        'Valida os prêmios conforme o mínimo oficial de dezenas da modalidade. Na Lotomania, a faixa "0 acertos" só conta como prêmio para jogos completos com 50 dezenas.',
    },
    coverage: {
      icon: '🗂️',
      title: 'Cobertura do banco local',
      summary:
        'Indica o intervalo de concursos armazenados no seu navegador/app (do menor até o maior concurso sincronizado) para esta modalidade.',
      example:
        'Se faltar algum concurso no meio, o app detecta as lacunas e evita misturar pares ou repetidas entre sorteios não consecutivos.',
    },
    accumulated: {
      icon: '🏦',
      title: 'Concurso acumulado',
      summary:
        'Significa que ninguém acertou a faixa principal naquele concurso; o valor do prêmio é somado à premiação principal do próximo sorteio.',
    },
    analysisWindow: {
      icon: '🪟',
      title: 'Janela de análise',
      summary:
        'Define quantos dos concursos mais recentes entram nos gráficos, médias e testes estatísticos. Janelas maiores reduzem ruído do acaso.',
      example:
        'Use "Todos" para avaliar estabilidade de longo prazo ou "Últimos 100" para observar oscilações recentes.',
    },
    recent20: {
      icon: '🗓️',
      title: 'Linha do tempo (últimos 20)',
      summary:
        'Mostra de forma visual em quais dos 20 concursos mais recentes a dezena selecionada foi sorteada (destaque) ou ficou ausente.',
    },
    maxGap: {
      icon: '🏔️',
      title: 'Atraso máximo histórico',
      summary:
        'O maior período consecutivo de concursos sem sair que esta dezena já enfrentou dentro da janela selecionada.',
      example:
        'Ajuda a entender que sequências longas de ausência acontecem naturalmente em processos aleatórios.',
    },
    totalPaid: {
      icon: '💵',
      title: 'Total pago na faixa',
      summary:
        'Soma do prêmio pago multiplicado pela quantidade de ganhadores ao longo de todos os concursos com vencedor na janela analisada.',
    },
    avgWinners: {
      icon: '👥',
      title: 'Média de ganhadores',
      summary:
        'Quantidade média de apostas premiadas por concurso em que houve ao menos 1 vencedor nessa faixa.',
      example:
        'Quando o prêmio principal é muito disputado, ele costuma ser dividido entre mais apostas.',
    },
    historyWinners: {
      icon: '🏆',
      title: 'Ganhadores da faixa principal',
      summary:
        'Acompanha quantas apostas acertaram o prêmio máximo em cada concurso. Zeros indicam sorteios acumulados.',
    },
    historyPrizes: {
      icon: '📈',
      title: 'Arrecadação vs Prêmio estimado',
      summary:
        'Compara o total arrecadado em apostas com o prêmio estimado do próximo concurso (que cresce quando acumula).',
    },
    multiBet: {
      icon: '🧮',
      title: 'Aposta múltipla (Desdobramento)',
      summary:
        'Ao marcar mais dezenas do que o mínimo oficial, o bilhete equivale a todas as combinações simples possíveis C(n, k) dentro dele.',
      example:
        'Na Mega-Sena, marcar 7 dezenas equivale a C(7, 6) = 7 apostas simples — aumenta a chance em 7×, e o custo também multiplica por 7×.',
    },
  },
  en: {
    chiSquare: {
      icon: '⚖️',
      title: 'Uniformity test (χ² / Chi-Square)',
      summary:
        'Checks whether every number appears with equal probability over time or shows unusual bias. We apply finite-population correction because balls are drawn without replacement.',
      example:
        'If p ≥ 0.05, draws look completely fair and random. If p < 0.05, there is a deviation (often normal in small sample windows).',
    },
    zScore: {
      icon: '🌡️',
      title: 'Z-Score (Hot / Cold)',
      summary:
        'Measures how many standard deviations a number is above or below its expected count. Values near 0 indicate normal behavior.',
      example:
        'Z ≥ +1.0 tags a number as "Hot" (drawn more than expected). Z ≤ -1.0 tags it as "Cold".',
    },
    expectedFreq: {
      icon: '🎯',
      title: 'Expected frequency',
      summary:
        'The average percentage of draws in which any number should appear under perfectly fair random drawings.',
      example:
        'Lotofácil: 15 ÷ 25 = 60%. Lotomania: 20 ÷ 100 = 20%. Mega-Sena: 6 ÷ 60 = 10%.',
    },
    currentDelay: {
      icon: '⏳',
      title: 'Current delay',
      summary:
        'How many consecutive draws have passed since the number last appeared. A delay of 0 means it appeared in the latest draw.',
      example:
        'Note: an overdue number is NOT "due" to hit next (Gambler’s Fallacy).',
    },
    meanGap: {
      icon: '📏',
      title: 'Average gap',
      summary:
        'The average number of draws a ball stays absent between two consecutive appearances.',
      example:
        'The ratio compares current delay to average gap: 2.0x means it has been absent twice as long as usual.',
    },
    variance: {
      icon: '📐',
      title: 'Average variance',
      summary:
        'Measures how spread out the drawn numbers are across the card. Lower values mean tighter clusters; higher values mean wider spread.',
    },
    frame: {
      icon: '🖼️',
      title: 'Frame vs Center',
      summary:
        'Splits the official betting card into two regions: Frame (border rows and columns) and Center (inner cells).',
      example:
        'Lotofácil (5×5): 16 frame numbers. Mega-Sena (6×10): 28. Lotomania (10×10): 36.',
    },
    repeats: {
      icon: '🔁',
      title: 'Repeats from previous draw',
      summary:
        'How many numbers from the current draw also appeared in the immediately preceding draw. Only counted for strictly consecutive draws.',
      example:
        'In Lotofácil (15 of 25), repeating around 9 numbers happens purely by chance.',
    },
    primes: {
      icon: '💎',
      title: 'Prime numbers',
      summary:
        'Numbers divisible only by 1 and themselves (2, 3, 5, 7, 11, 13...). Used purely as a structural filter.',
    },
    fibonacci: {
      icon: '🐚',
      title: 'Fibonacci numbers',
      summary:
        'Sequence where each term is the sum of the two before it (1, 2, 3, 5, 8, 13, 21, 34, 55, 89).',
    },
    consecutive: {
      icon: '🔗',
      title: 'Max consecutive run',
      summary:
        'Length of the longest chain of neighboring integers drawn together in the same draw.',
      example:
        'If 04, 05, 06, and 07 appear together, the max consecutive run is 4.',
    },
    pairs: {
      icon: '🤝',
      title: 'Top co-occurring pairs',
      summary:
        'Pairs of numbers that appeared together most frequently within the selected historical window.',
    },
    score: {
      icon: '🏅',
      title: 'Score (0–100)',
      summary:
        'A relative rating summarizing the selected model’s historical signals. 100 is highest-ranked and 0 is lowest-ranked.',
      example:
        'This is NOT a real winning probability. Every ball still has equal odds in a fair draw.',
    },
    ewma: {
      icon: '🔥',
      title: 'Recent Frequency (EWMA)',
      summary:
        'Exponentially weighted moving average: gives more weight to recent draws and decays older draws gradually.',
    },
    overdueModel: {
      icon: '⏱️',
      title: 'Overdue / Gap Model',
      summary:
        'Scores each number by comparing current delay against its smoothed historical average gap (Bayesian-smoothed to avoid division by zero).',
    },
    markov: {
      icon: '🔄',
      title: 'Markov Affinity',
      summary:
        'Measures how often each number appeared in the next draw following the numbers drawn in the latest draw (Laplace-smoothed).',
    },
    ensemble: {
      icon: '🎛️',
      title: 'Ensemble (Blended Model)',
      summary:
        'Combines Recent Frequency, Overdue, and Markov scores using the weights set by the sliders.',
    },
    temperature: {
      icon: '🎲',
      title: 'Exploration (Temperature)',
      summary:
        'Controls how strongly the bet generator favors top-scored numbers versus exploring varied combinations.',
      example:
        'Low values (~0.5) act nearly uniform; high values (~2.5+) concentrate picks at the top of the ranking.',
    },
    backtest: {
      icon: '⏪',
      title: 'Walk-Forward Backtest (zero look-ahead)',
      summary:
        'Honest historical simulation: to score draw #N, the algorithm only sees past draws (#1 to #N−1), never future outcomes.',
      example:
        'Always benchmarked against uniform random picks to verify whether patterns truly beat chance.',
    },
    betsBacktest: {
      icon: '🎟️',
      title: 'Generated Bets Backtest',
      summary:
        'Checks the exact generated bets above against recent draws, compared to the same number of random bets.',
    },
    medianPrize: {
      icon: '💰',
      title: 'Average vs Median prize',
      summary:
        'The average divides total paid prizes by winning draws. The median is the middle value when payouts are sorted.',
      example:
        'Because huge special draws skew the average upward, the median often reflects a more typical payout.',
    },
    winRate: {
      icon: '📈',
      title: 'Winning draw rate',
      summary:
        'Percentage of analyzed draws where at least one ticket won in that tier. Rolled-over draws (R$ 0) are excluded from the paid average.',
    },
    oddEven: {
      icon: '🔢',
      title: 'Odd count distribution',
      summary:
        'Shows how many odd numbers typically appear together per draw (the rest are even).',
    },
    sum: {
      icon: '🔔',
      title: 'Sum distribution',
      summary:
        'Adds up all drawn numbers per draw and groups them into buckets. By the Central Limit Theorem, it tends toward a bell curve.',
    },
    factorBars: {
      icon: '📊',
      title: '3-factor bars (0–100)',
      summary:
        'Break down each number’s score: 🔴 Red = Recent frequency (EWMA), 🟠 Orange = Smoothed delay/gap, 🔵 Blue = Markov affinity.',
      example:
        'Hover any row’s bars to see the exact numeric values for that number.',
    },
    reasonHot: {
      icon: '🔥',
      title: 'Hot recently',
      summary: 'Recent Frequency (EWMA) score for this number is ≥ 70.',
    },
    reasonCold: {
      icon: '🧊',
      title: 'Cold recently',
      summary: 'Recent Frequency (EWMA) score for this number is ≤ 30.',
    },
    reasonOverdue: {
      icon: '⏳',
      title: 'Above average gap',
      summary: 'Current delay is at least 25% higher than this number’s average gap (ratio ≥ 1.25x).',
    },
    reasonMarkov: {
      icon: '🔵',
      title: 'Strong Markov affinity',
      summary: 'Markov conditional transition score is ≥ 70 given the latest draw.',
    },
    reasonBalanced: {
      icon: '⚖️',
      title: 'Balanced signal',
      summary: 'None of the three signals hit an extreme; values are close to the middle.',
    },
    logScale: {
      icon: '📉',
      title: 'Logarithmic scale (Log)',
      summary:
        'Compresses large ranges so small payouts and massive jackpots remain readable side by side.',
    },
    completeBet: {
      icon: '✅',
      title: 'Complete bet rule',
      summary:
        'Validates prize tiers against the official minimum bet size. In Lotomania, 0 hits only counts as a prize on full 50-number tickets.',
    },
    coverage: {
      icon: '🗂️',
      title: 'Local database coverage',
      summary:
        'Shows the range of draw numbers stored locally (from oldest to newest synced draw) for this game.',
      example:
        'When gaps exist, the app avoids mixing pairs or repeats across non-consecutive draws.',
    },
    accumulated: {
      icon: '🏦',
      title: 'Rolled-over draw',
      summary:
        'No ticket hit the top prize tier on this draw, so the jackpot rolls over to the next draw.',
    },
    analysisWindow: {
      icon: '🪟',
      title: 'Analysis window',
      summary:
        'Controls how many of the most recent draws feed charts, averages, and statistical tests. Larger windows reduce random noise.',
      example:
        'Use "All" to inspect long-term stability or "Last 100" to examine recent fluctuations.',
    },
    recent20: {
      icon: '🗓️',
      title: 'Timeline (last 20)',
      summary:
        'Visually highlights in which of the last 20 draws the selected number appeared or stayed absent.',
    },
    maxGap: {
      icon: '🏔️',
      title: 'Max historical gap',
      summary:
        'The longest consecutive streak of absences this number has recorded within the selected window.',
      example:
        'Shows that long dry spells occur naturally in fair random processes.',
    },
    totalPaid: {
      icon: '💵',
      title: 'Total paid in tier',
      summary:
        'Sum of prize payouts multiplied by winners across all winning draws in the selected window.',
    },
    avgWinners: {
      icon: '👥',
      title: 'Average winners',
      summary:
        'Average number of winning tickets per draw where at least 1 ticket won in that tier.',
      example:
        'Popular jackpots tend to be split across more winning tickets.',
    },
    historyWinners: {
      icon: '🏆',
      title: 'Top-tier winners',
      summary:
        'Tracks how many tickets matched the top prize tier on each draw. Zeros represent rolled-over draws.',
    },
    historyPrizes: {
      icon: '📈',
      title: 'Collected vs Estimated prize',
      summary:
        'Compares total ticket sales collected against the estimated jackpot for the next draw.',
    },
    multiBet: {
      icon: '🧮',
      title: 'Multiple bet (Combinations)',
      summary:
        'Picking more numbers than the minimum creates all simple C(n, k) combinations within your ticket.',
      example:
        'In Mega-Sena, 7 numbers equal C(7, 6) = 7 simple bets — 7× the jackpot chance and 7× the ticket cost.',
    },
  },
};
