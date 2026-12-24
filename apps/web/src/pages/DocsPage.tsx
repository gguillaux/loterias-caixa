import { GAME_IDS, getGameConfig, type GameId } from '@loterias/core';
import { BookOpen, Database, FlaskConical, Search, ShieldCheck, Sigma, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { GLOSSARY } from '../i18n/glossary';
import { useI18n } from '../i18n/I18nContext';

function nCrBigInt(n: number, k: number): bigint {
  if (k < 0 || k > n) return 0n;
  const r = Math.min(k, n - k);
  let res = 1n;
  for (let i = 1; i <= r; i++) {
    res = (res * BigInt(n - r + i)) / BigInt(i);
  }
  return res;
}

export function DocsPage() {
  const { locale } = useI18n();
  const isPt = locale === 'pt-BR';
  const [glossaryQuery, setGlossaryQuery] = useState('');
  const [calcGame, setCalcGame] = useState<GameId>('megasena');
  const [calcBetSize, setCalcBetSize] = useState<number>(6);

  const calcCfg = getGameConfig(calcGame);
  const clampedBetSize = Math.max(calcCfg.minBetSize, Math.min(calcCfg.maxBetSize, calcBetSize));

  const calcStats = useMemo(() => {
    const simpleBets = nCrBigInt(clampedBetSize, calcCfg.minBetSize);
    const totalCombos = nCrBigInt(calcCfg.numberCount, calcCfg.drawSize);
    const winningCombos = nCrBigInt(clampedBetSize, calcCfg.drawSize);
    const oddsFloat =
      winningCombos > 0n ? Number(totalCombos) / Number(winningCombos) : Infinity;
    const oddsRounded = Number.isFinite(oddsFloat) ? Math.max(1, Math.round(oddsFloat)) : 0;
    const expectedFreqPct = (calcCfg.drawSize / calcCfg.numberCount) * 100;
    const coinFlips = oddsRounded > 1 ? Math.log2(oddsRounded) : 0;
    const daysAnalogy = oddsRounded / 86_400;
    const yearsAnalogy = daysAnalogy / 365.25;

    return {
      simpleBets: Number(simpleBets),
      oddsRounded,
      expectedFreqPct,
      coinFlips,
      daysAnalogy,
      yearsAnalogy,
    };
  }, [calcCfg.drawSize, calcCfg.minBetSize, calcCfg.numberCount, clampedBetSize]);

  const handleSelectCalcGame = (nextGame: GameId) => {
    setCalcGame(nextGame);
    setCalcBetSize(getGameConfig(nextGame).minBetSize);
  };

  const glossaryEntries = useMemo(() => {
    const entries = Object.entries(GLOSSARY[locale]);
    const q = glossaryQuery.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      ([, item]) =>
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.icon.includes(q) ||
        (item.example?.toLowerCase().includes(q) ?? false),
    );
  }, [locale, glossaryQuery]);

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const formatTimeAnalogy = () => {
    if (calcStats.yearsAnalogy >= 1) {
      return isPt
        ? `${calcStats.yearsAnalogy.toFixed(calcStats.yearsAnalogy >= 10 ? 1 : 2)} anos`
        : `${calcStats.yearsAnalogy.toFixed(calcStats.yearsAnalogy >= 10 ? 1 : 2)} years`;
    }
    if (calcStats.daysAnalogy >= 1) {
      return isPt
        ? `${calcStats.daysAnalogy.toFixed(1)} dias`
        : `${calcStats.daysAnalogy.toFixed(1)} days`;
    }
    const hours = calcStats.oddsRounded / 3600;
    return isPt ? `${hours.toFixed(1)} horas` : `${hours.toFixed(1)} hours`;
  };

  return (
    <>
      {/* Hero + Table of Contents */}
      <section className="card">
        <div className="card-header" style={{ marginBottom: 10 }}>
          <div>
            <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '1.25rem' }}>
              <BookOpen size={20} color="var(--accent)" />
              {isPt ? '📚 Guia Didático & Ciência Estatística' : '📚 Didactic Guide & Statistical Science'}
            </h2>
            <div className="card-subtitle">
              {isPt
                ? 'Entenda em linguagem simples como os dados são validados, o que cada gráfico significa e como funcionam os modelos de pontuação e backtest.'
                : 'Plain-language guide explaining data validation, what every chart means, and how scoring models and backtests work.'}
            </div>
          </div>
        </div>

        <nav className="docs-toc" aria-label={isPt ? 'Índice da documentação' : 'Documentation sections'}>
          <a href="#doc-math" onClick={(e) => { e.preventDefault(); scrollTo('doc-math'); }}>
            {isPt ? '🎯 1. Probabilidade Real' : '🎯 1. True Odds'}
          </a>
          <a href="#doc-validation" onClick={(e) => { e.preventDefault(); scrollTo('doc-validation'); }}>
            {isPt ? '🛡️ 2. Dados & Validação' : '🛡️ 2. Data & Validation'}
          </a>
          <a href="#doc-stats" onClick={(e) => { e.preventDefault(); scrollTo('doc-stats'); }}>
            {isPt ? '🧪 3. Estatísticas & Prêmios' : '🧪 3. Statistics & Prizes'}
          </a>
          <a href="#doc-models" onClick={(e) => { e.preventDefault(); scrollTo('doc-models'); }}>
            {isPt ? '🎛️ 4. Modelos de Score' : '🎛️ 4. Scoring Models'}
          </a>
          <a href="#doc-backtest" onClick={(e) => { e.preventDefault(); scrollTo('doc-backtest'); }}>
            {isPt ? '⏪ 5. Backtest Científico' : '⏪ 5. Scientific Backtest'}
          </a>
          <a href="#doc-glossary" onClick={(e) => { e.preventDefault(); scrollTo('doc-glossary'); }}>
            {isPt ? '📖 6. Glossário Completo' : '📖 6. Full Glossary'}
          </a>
        </nav>
      </section>

      {/* Section 1 */}
      <section id="doc-math" className="card docs-section">
        <div className="card-header">
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sigma size={18} color="var(--accent)" />
            {isPt
              ? '🎯 1. A Verdade Matemática das Loterias'
              : '🎯 1. The Mathematical Truth About Lotteries'}
          </h3>
        </div>

        <p>
          {isPt
            ? 'Cada sorteio da Caixa é um evento independente e sem memória: o globo não lembra quais bolas saíram ontem. Por isso, nenhum algoritmo — nem inteligência artificial — consegue prever com certeza o próximo concurso.'
            : 'Every lottery draw is an independent, memoryless event: the drum does not remember yesterday’s balls. No algorithm — not even AI — can predict future draws with certainty.'}
        </p>

        <div className="docs-callout">
          <strong>{isPt ? '⚠️ Duas armadilhas mentais clássicas:' : '⚠️ Two classic cognitive traps:'}</strong>
          <ul style={{ marginTop: 6, marginBottom: 0 }}>
            <li>
              <strong>⏳ {isPt ? 'Falácia do Apostador:' : 'Gambler’s Fallacy:'}</strong>{' '}
              {isPt
                ? 'achar que uma dezena muito atrasada está "obrigada" a sair logo. A chance dela no próximo sorteio continua exatamente igual à de qualquer outra.'
                : 'thinking an overdue number is "due" to hit soon. Its probability next draw is identical to every other number.'}
            </li>
            <li>
              <strong>🔥 {isPt ? 'Ilusão da Mão Quente:' : 'Hot-Hand Illusion:'}</strong>{' '}
              {isPt
                ? 'achar que uma dezena que saiu várias vezes recentemente está "em boa fase" e continuará saindo mais.'
                : 'thinking a ball that appeared recently is on a streak and will keep hitting more often.'}
            </li>
          </ul>
        </div>

        {/* Interactive Odds & Analogy Calculator */}
        <div
          style={{
            marginTop: 14,
            padding: 14,
            borderRadius: 12,
            background: 'var(--bg)',
            border: '1px solid var(--border)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
              marginBottom: 12,
            }}
          >
            <strong style={{ fontSize: '0.94rem' }}>
              {isPt
                ? '🧮 Calculadora de Chances & Analogia Real'
                : '🧮 Odds & Real-World Analogy Calculator'}
            </strong>
            <div className="segmented">
              {GAME_IDS.map((id) => (
                <button
                  key={id}
                  type="button"
                  className={calcGame === id ? 'active' : ''}
                  onClick={() => handleSelectCalcGame(id)}
                >
                  {getGameConfig(id).name}
                </button>
              ))}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
              marginBottom: 12,
            }}
          >
            <label style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              🎟️ {isPt ? 'Dezenas marcadas no bilhete:' : 'Numbers picked on ticket:'}{' '}
              <strong style={{ color: 'var(--text)' }} className="tabular">
                {clampedBetSize}
              </strong>
            </label>
            <input
              type="range"
              style={{ flex: 1, minWidth: 160, accentColor: 'var(--accent)' }}
              min={calcCfg.minBetSize}
              max={calcCfg.maxBetSize}
              disabled={calcCfg.minBetSize === calcCfg.maxBetSize}
              value={clampedBetSize}
              onChange={(e) => setCalcBetSize(Number(e.target.value))}
            />
            <span className="badge tabular">
              {calcCfg.minBetSize === calcCfg.maxBetSize
                ? isPt
                  ? `Fixo (${calcCfg.minBetSize})`
                  : `Fixed (${calcCfg.minBetSize})`
                : `${calcCfg.minBetSize}–${calcCfg.maxBetSize}`}
            </span>
          </div>

          <div className="grid-4">
            <div style={{ background: 'var(--bg-elevated)', padding: 10, borderRadius: 10, border: '1px solid var(--border)' }}>
              <div className="kpi-label">🧮 {isPt ? 'Apostas simples equiv.' : 'Equiv. simple bets'}</div>
              <div className="kpi-value tabular" style={{ fontSize: '1.15rem' }}>
                {calcStats.simpleBets.toLocaleString(locale)}
              </div>
            </div>
            <div style={{ background: 'var(--bg-elevated)', padding: 10, borderRadius: 10, border: '1px solid var(--border)' }}>
              <div className="kpi-label">🏆 {isPt ? 'Chance prêmio máximo' : 'Jackpot odds'}</div>
              <div className="kpi-value tabular" style={{ fontSize: '1.05rem', color: 'var(--accent)' }}>
                {isPt ? '1 em ' : '1 in '}
                {calcStats.oddsRounded.toLocaleString(locale)}
              </div>
            </div>
            <div style={{ background: 'var(--bg-elevated)', padding: 10, borderRadius: 10, border: '1px solid var(--border)' }}>
              <div className="kpi-label">🪙 {isPt ? 'Caras seguidas (moeda)' : 'Consecutive coin flips'}</div>
              <div className="kpi-value tabular" style={{ fontSize: '1.15rem' }}>
                {calcStats.coinFlips.toFixed(1)}
              </div>
            </div>
            <div style={{ background: 'var(--bg-elevated)', padding: 10, borderRadius: 10, border: '1px solid var(--border)' }}>
              <div className="kpi-label">⏱️ {isPt ? '1 segundo exato em...' : '1 exact second in...'}</div>
              <div className="kpi-value tabular" style={{ fontSize: '1.1rem' }}>
                {formatTimeAnalogy()}
              </div>
            </div>
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 8 }}>
            💡{' '}
            {isPt
              ? `Frequência esperada por bola na ${calcCfg.name}: ${calcStats.expectedFreqPct.toFixed(0)}% (${calcCfg.drawSize} ÷ ${calcCfg.numberCount}).`
              : `Expected frequency per ball in ${calcCfg.name}: ${calcStats.expectedFreqPct.toFixed(0)}% (${calcCfg.drawSize} ÷ ${calcCfg.numberCount}).`}
          </div>
        </div>

        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table>
            <thead>
              <tr>
                <th>{isPt ? '🎲 Modalidade' : '🎲 Game'}</th>
                <th>{isPt ? '🎱 Universo / Sorteadas' : '🎱 Pool / Drawn'}</th>
                <th>{isPt ? '🎟️ Aposta mín–máx' : '🎟️ Bet size'}</th>
                <th>{isPt ? '🏆 Chance do prêmio máximo' : '🏆 Jackpot odds'}</th>
                <th>{isPt ? '🎯 Freq. esperada/bola' : '🎯 Expected freq/ball'}</th>
                <th>{isPt ? '🖼️ Volante (Moldura)' : '🖼️ Grid (Frame)'}</th>
              </tr>
            </thead>
            <tbody className="tabular">
              <tr>
                <td><strong>🍀 Lotofácil</strong></td>
                <td>25 / 15</td>
                <td>15 – 20</td>
                <td>{isPt ? '1 em 3.268.760' : '1 in 3,268,760'}</td>
                <td>60%</td>
                <td>5×5 (16)</td>
              </tr>
              <tr>
                <td><strong>🔮 Lotomania</strong></td>
                <td>100 / 20</td>
                <td>50</td>
                <td>{isPt ? '1 em 11.372.635' : '1 in 11,372,635'}</td>
                <td>20%</td>
                <td>10×10 (36)</td>
              </tr>
              <tr>
                <td><strong>💰 Mega-Sena</strong></td>
                <td>60 / 6</td>
                <td>6 – 20</td>
                <td>{isPt ? '1 em 50.063.860' : '1 in 50,063,860'}</td>
                <td>10%</td>
                <td>6×10 (28)</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 2 */}
      <section id="doc-validation" className="card docs-section">
        <div className="card-header">
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Database size={18} color="var(--accent)" />
            {isPt
              ? '🛡️ 2. Coleta de Dados e Lógica de Validação'
              : '🛡️ 2. Data Fetching & Validation Logic'}
          </h3>
        </div>

        <p>
          {isPt
            ? 'Para garantir estatísticas confiáveis mesmo em uso offline, todo dado passa por regras rigorosas de integridade antes de entrar nos cálculos:'
            : 'To keep statistics trustworthy even offline, every draw passes strict integrity checks before entering any calculation:'}
        </p>

        <ul>
          <li>
            <strong>🌐 {isPt ? 'Fonte oficial e cache offline:' : 'Official source & offline cache:'}</strong>{' '}
            {isPt
              ? 'os resultados são baixados diretamente da API JSON pública da Caixa (servicebus2.caixa.gov.br) e salvos no IndexedDB do navegador (ou no Electron via origin app:// seguro).'
              : 'results come directly from Caixa’s JSON API and are stored locally in IndexedDB (inside Electron on a secure app:// origin).'}
          </li>
          <li>
            <strong>🧹 {isPt ? 'Deduplicação por concurso:' : 'Strict deduplication by draw number:'}</strong>{' '}
            {isPt
              ? 'ao contrário das planilhas antigas da Caixa (que repetiam o mesmo concurso uma vez para cada cidade ganhadora), aqui cada par (modalidade, concurso) existe exatamente uma vez.'
              : 'unlike Caixa’s legacy HTML tables (which repeated a draw once per winning city), each (game, concurso) exists strictly once.'}
          </li>
          <li>
            <strong>🧩 {isPt ? 'Proteção contra lacunas (blocos contíguos):' : 'Contiguous-block gap protection:'}</strong>{' '}
            {isPt
              ? 'se faltar algum concurso intermediário (por exemplo, você cancelou um sync completo no meio), o motor só calcula repetidas, transições de Markov e intervalos (gaps) entre concursos estritamente vizinhos (#N e #N+1).'
              : 'if any draw is missing between two saved records, repeats, Markov transitions, and gaps are only calculated across strictly consecutive draws (#N and #N+1).'}
          </li>
          <li>
            <strong>✅ {isPt ? 'Regra do "00" e aposta completa:' : '"00" ball & complete-bet rule:'}</strong>{' '}
            {isPt
              ? 'na Lotomania, o número 00 fica no canto inferior direito do volante 10×10 (igual ao bilhete físico) e o prêmio de "0 acertos" só é contabilizado em apostas completas com 50 dezenas.'
              : 'in Lotomania, ball 00 sits at the bottom-right corner of the 10×10 card, and the 0-hit prize tier only counts on full 50-number bets.'}
          </li>
          <li>
            <strong>🔒 {isPt ? 'Sanitização e segurança (JSON/CSV/IPC):' : 'Sanitization & security (JSON/CSV/IPC):'}</strong>{' '}
            {isPt
              ? 'ao importar backups ou planilhas CSV, valores inválidos, duplicados e textos acima do limite são sanitizados; ao exportar CSV, nomes iniciados por =, +, - ou @ são neutralizados contra injeção de fórmulas.'
              : 'imported JSON/CSV data is sanitized with size and length limits; exported CSV names neutralize leading =, +, -, or @ formula injection prefixes.'}
          </li>
        </ul>
      </section>

      {/* Section 3 */}
      <section id="doc-stats" className="card docs-section">
        <div className="card-header">
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FlaskConical size={18} color="var(--accent)" />
            {isPt
              ? '🧪 3. A Ciência Estatística por Trás das Métricas'
              : '🧪 3. The Statistical Science Behind Every Metric'}
          </h3>
        </div>

        <p>
          <strong>⚖️ {isPt ? 'Teste Qui-Quadrado (χ²) com correção de população finita:' : 'Finite-Population-Corrected Chi-Square (χ²):'}</strong>{' '}
          {isPt
            ? 'como as bolas de um mesmo concurso são retiradas sem reposição, existe uma pequena correlação negativa entre elas (se uma sai, sobram menos vagas para as outras). Por isso multiplicamos o χ² clássico pelo fator de população finita:'
            : 'because balls in a single draw are sampled without replacement, per-number variance shrinks slightly. We scale the classic Pearson statistic by the finite-population correction factor:'}
        </p>

        <div className="docs-formula">
          📐 χ²_corrigido = ((N - 1) / (N - k)) × Σ ((Observado_i - Esperado)² / Esperado)
        </div>

        <p>
          {isPt
            ? 'Onde N é o total de números no volante (25, 60 ou 100) e k é a quantidade sorteada (15, 6 ou 20). Se o p-valor resultar ≥ 0,05, não há evidência estatística contra um sorteio perfeitamente justo.'
            : 'Where N is the pool size (25, 60, or 100) and k is the number drawn (15, 6, or 20). A p-value ≥ 0.05 means no statistical evidence against a fair uniform draw.'}
        </p>

        <ul>
          <li>
            <strong>🌡️ {isPt ? 'Z-Score (Quente / Fria / Neutra):' : 'Z-Score (Hot / Cold / Neutral):'}</strong>{' '}
            {isPt
              ? 'usa o desvio-padrão binomial √(sorteios × p × (1−p)) para comparar cada bola com o esperado. ≥ +1,0 é marcada como Quente; ≤ −1,0 como Fria.'
              : 'uses binomial standard deviation √(draws × p × (1−p)). Values ≥ +1.0 are tagged Hot; ≤ −1.0 are tagged Cold.'}
          </li>
          <li>
            <strong>🔔 {isPt ? 'Distribuição da Soma (Teorema Central do Limite):' : 'Sum Distribution (Central Limit Theorem):'}</strong>{' '}
            {isPt
              ? 'ao somar várias bolas aleatórias, resultados extremos (só números baixos ou só altos) têm pouquíssimas combinações possíveis, enquanto somas centrais formam uma curva em sino.'
              : 'extreme sums have very few combinations, whereas mid-range sums cluster into a bell curve.'}
          </li>
          <li>
            <strong>💰 {isPt ? 'Média vs Mediana nos Prêmios:' : 'Mean vs Median Prize Payouts:'}</strong>{' '}
            {isPt
              ? 'na aba Prêmios, excluímos concursos acumulados (R$ 0) da média paga para não achatar o valor real. Exibimos também a mediana porque concursos especiais (como Mega da Virada) inflam fortemente a média.'
              : 'the Prizes tab excludes rolled-over (R$ 0) draws from paid averages, and shows the median because giant special draws heavily skew the mean.'}
          </li>
        </ul>
      </section>

      {/* Section 4 */}
      <section id="doc-models" className="card docs-section">
        <div className="card-header">
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <TrendingUp size={18} color="var(--accent)" />
            {isPt
              ? '🎛️ 4. Como Funcionam os Modelos de Pontuação (0–100)'
              : '🎛️ 4. How Scoring Models Work (0–100)'}
          </h3>
        </div>

        <p>
          {isPt
            ? 'Na aba Probabilidade, cada dezena recebe três sinais independentes normalizados entre 0 e 100 (as três barras coloridas do ranking):'
            : 'In the Likelihood tab, every number receives three independent signals normalized from 0 to 100 (the three colored bars in the ranking):'}
        </p>

        <ul>
          <li>
            <strong>🔴 {isPt ? 'Frequência Recente (EWMA):' : 'Recent Frequency (EWMA):'}</strong>{' '}
            {isPt
              ? 'cada sorteio antigo perde peso segundo exp(−0,015 × idade). Assim, concursos das últimas semanas influenciam mais do que sorteios de anos atrás.'
              : 'older draws decay exponentially by exp(−0.015 × age), giving more influence to recent draws.'}
          </li>
          <li>
            <strong>🟠 {isPt ? 'Atraso / Gap (Suavização Bayesiana):' : 'Overdue / Gap (Bayesian-Smoothed):'}</strong>{' '}
            {isPt
              ? 'calcula a função de risco 1 − exp(−atraso / média_suavizada), onde média_suavizada = (soma_gaps + gap_esperado) / (qtd_gaps + 1). Isso evita notas zeradas quando a média empírica é zero.'
              : 'computes hazard 1 − exp(−delay / smoothed_mean), where smoothed_mean = (gap_sum + expected_gap) / (gap_count + 1).'}
          </li>
          <li>
            <strong>🔵 {isPt ? 'Afinidade de Markov (1ª Ordem):' : '1st-Order Markov Affinity:'}</strong>{' '}
            {isPt
              ? 'calcula a média das probabilidades condicionais suavizadas por Laplace de cada bola sair após o conjunto exato do último concurso: (transições + p_esperado) / (total + 1).'
              : 'averages Laplace-smoothed conditional transition probabilities from each ball in the latest draw: (hits + expected_p) / (total + 1).'}
          </li>
        </ul>

        <div className="docs-formula">
          ⚙️ Score_final = min_max_0_100( w_freq × Freq + w_atraso × Atraso + w_markov × Markov )
        </div>

        <p>
          🎲{' '}
          {isPt
            ? 'O Gerador Inteligente sorteia combinações únicas sem reposição usando peso (0,15 + Score/100)^temperatura, respeitando fixas, excluídas e filtros estruturais (ímpares, soma, moldura e repetidas).'
            : 'The Smart Bet Generator samples unique tickets without replacement using weight (0.15 + Score/100)^temperature, enforcing locked, excluded, and structural filters.'}
        </p>
      </section>

      {/* Section 5 */}
      <section id="doc-backtest" className="card docs-section">
        <div className="card-header">
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={18} color="var(--accent)" />
            {isPt
              ? '⏪ 5. Validação Científica: Backtest sem Vazamento Futuro'
              : '⏪ 5. Scientific Validation: Zero-Leakage Backtesting'}
          </h3>
        </div>

        <p>
          {isPt
            ? 'Existem dois modos complementares de validação na aba Probabilidade — ambos comparam diretamente contra escolhas aleatórias uniformes:'
            : 'There are two complementary validation modes in the Likelihood tab — both compare directly against uniform random picks:'}
        </p>

        <ul>
          <li>
            <strong>⏪ {isPt ? 'Modelo (Walk-Forward):' : 'Model (Walk-Forward):'}</strong>{' '}
            {isPt
              ? 'o simulador caminha concurso por concurso no passado. Para pontuar o sorteio #t, ele usa somente dados acumulados de #1 até #t−1 (zero vazamento futuro / look-ahead bias). Depois revela #t, conta os acertos e compara com um palpite aleatório.'
              : 'steps draw by draw through history. To score draw #t, it only uses state accumulated from #1 to #t−1 (zero look-ahead bias), then checks hits against a uniform random pick.'}
          </li>
          <li>
            <strong>🎟️ {isPt ? 'Jogos gerados:' : 'Generated bets:'}</strong>{' '}
            {isPt
              ? 'avalia exatamente a lista de apostas geradas acima contra os últimos concursos (incluindo a regra de 0 acertos apenas para jogos completos na Lotomania), comparada à mesma quantidade de bilhetes aleatórios.'
              : 'evaluates the exact tickets generated above against recent draws (counting Lotomania 0-hit tier only for complete tickets), compared against an equal number of random tickets.'}
          </li>
        </ul>

        <div className="docs-callout">
          💡{' '}
          {isPt
            ? 'Dica científica: execute o backtest várias vezes (50, 100 e 200 concursos). Como sorteios são justos e independentes, você verá na prática que a média do modelo oscila muito perto da média aleatória — provando por que este app é um laboratório educativo de estatística, não uma máquina de prever o futuro.'
            : 'Scientific takeaway: run the backtest across 50, 100, and 200 draws. Because draws are fair and independent, you will see the model average fluctuate right around the random baseline — confirming this app is an educational statistics lab.'}
        </div>
      </section>

      {/* Section 6: Live Glossary */}
      <section id="doc-glossary" className="card docs-section">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              {isPt ? '📖 6. Glossário Interativo Completo' : '📖 6. Complete Interactive Glossary'}
            </h3>
            <div className="card-subtitle">
              {isPt
                ? 'Os mesmos termos exibidos ao passar o mouse (?) em qualquer tela do aplicativo.'
                : 'The exact same definitions displayed when hovering (?) anywhere inside the app.'}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 220 }}>
            <Search size={16} color="var(--text-muted)" />
            <input
              className="input"
              style={{ flex: 1 }}
              placeholder={isPt ? 'Filtrar conceito...' : 'Filter concept...'}
              value={glossaryQuery}
              onChange={(e) => setGlossaryQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="glossary-grid">
          {glossaryEntries.map(([key, item]) => (
            <article key={key} className="glossary-card">
              <h4>
                {item.icon} {item.title}
              </h4>
              <p>{item.summary}</p>
              {item.example && <div className="glossary-example">{item.example}</div>}
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
