/** Every piece of text the player sees, in Turkish. See en.js for English. */

const dayAndMonth = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long' });

const stageNames = {
  easy: 'Kolay',
  oneWay: 'Tek Yönlü',
  tall: 'Uzun Tüp',
  hidden: 'Gizli Renk',
  cracked: 'Çatlak Tüp',
  locked: 'Kilitli Tüp',
  half: 'Yarım Tüp',
  oil: 'Yağ',
  master: 'Karışık',
  giant: 'Dev'
};
const stageRules = {
  easy: 'Düz tüpler',
  oneWay: 'Tek yönlü tüp',
  tall: '5 birimlik uzun tüp',
  hidden: 'Alttaki renkler gizli',
  cracked: '3 kez dolan çatlak tüp',
  locked: 'Anahtar renkli buzlu tüp',
  half: '2 birimlik yarım tüp',
  oil: 'Hep üstte duran yağ',
  master: 'Her seviyede 3–4 karışık kural',
  giant: '12–16 renkli dev tahtalar'
};
/** The sections of the mixed levels, which share a stage name (see sectionName). */
const sectionNames = {
  masterEasy: 'Karışık · Kolay',
  masterMid: 'Karışık · Orta',
  masterHard: 'Karışık · Zor'
};
const roundNames = {
  start: 'Başlangıç',
  r1: 'Tur 1 · Tanışma',
  r2: 'Tur 2 · Orta',
  r3: 'Tur 3 · Zor',
  master: 'Büyük karma',
  big: 'Büyükler'
};
const moves = (count) => `${count} hamle`;
/** Seconds as m:ss, or h:mm:ss past an hour. */
const duration = (seconds) => {
  const pad = (value) => String(value).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = pad(seconds % 60);
  return hours > 0 ? `${hours}:${pad(minutes)}:${rest}` : `${minutes}:${rest}`;
};
// Rules that change the board get a word in the subtitle; the undo limit shows on its button.
const ruleTags = {
  hiddenColors: 'Gizli renk',
  tallTubes: 'Uzun tüp',
  halfTube: 'Yarım tüp',
  oneWayTube: 'Tek yönlü',
  crackedTube: 'Çatlak tüp',
  lockedTube: 'Kilitli tüp',
  oil: 'Yağ'
};
const ruleNames = {
  basics: 'Nasıl oynanır',
  limitedUndo: 'Sınırlı geri alma',
  oneWayTube: 'Tek yönlü tüp',
  tallTubes: 'Uzun tüp',
  hiddenColors: 'Gizli renkler',
  crackedTube: 'Çatlak tüp',
  lockedTube: 'Kilitli tüp',
  halfTube: 'Yarım tüp',
  oil: 'Yağ'
};
const ruleTexts = {
  basics: () =>
    'Bir tüpe dokun, sonra başka bir tüpe: üstteki renk oraya dökülür. Sıvı boş bir tüpe ya da ' +
    'aynı rengin üstüne dökülebilir. Tek renkle dolan tüpün kapağı kapanır; hepsi kapanınca ' +
    'ya da boş kalınca kazanırsın.',
  limitedUndo: ({ undoLimit }) =>
    `Bu bölümde her seviyede ${undoLimit} geri alma hakkın var; baştan başlayınca yenilenir. ` +
    'Hakların bitince kazandığın ekstra geri almalar kullanılır.',
  hiddenColors: () => 'Alttaki renkler gizli; üstündekiler döküldükçe görünür.',
  tallTubes: ({ capacity }) =>
    `Her tüp ${capacity} birim alır, her renkten de ${capacity} birim var.`,
  halfTube: () => 'Yalnızca 2 birim alır, bir rengin tamamı sığmaz; bitirmek için boş kalmalı.',
  oneWayTube: () => 'İçine dökebilirsin ama dışına dökemezsin. İçine tek bir renk koy.',
  crackedTube: () => 'İçine yalnızca 3 kez dökebilirsin, dışına her zaman.',
  lockedTube: () =>
    'Buzla kaplı; kilidindeki renkte bir tüp tamamlanınca buzu çözülür ve kullanılabilir.',
  oil: () => 'Suyun üstünde durur: su yağın altına geçer, yağ kalkmadan altındaki su dökülmez.'
};
const winTitles = ['Tebrikler!', 'Tebrikler!', 'Harika!', 'Mükemmel!'];

export const tr = {
  levelTitle: (level) => `Seviye ${level}`,
  dailyTitle: (date, solved) =>
    `Günün bulmacası · ${dayAndMonth.format(date)}${solved ? ' ✓' : ''}`,
  moves,
  stageName: (stageId) => stageNames[stageId],
  /** A section of the level list: its stage, or for the mixed ones which of them. */
  sectionName: (sectionId, stageId) => sectionNames[sectionId] ?? stageNames[stageId],
  /** The heading of a round of sections in the level list. */
  roundName: (roundId) => roundNames[roundId],
  /** The stage, then the rules the level adds; past two, just how many (the info has them). */
  levelSubtitle: (stageId, rules, moveCount) => {
    const tags = rules.filter((rule) => rule in ruleTags).map((rule) => ruleTags[rule]);
    return [
      stageNames[stageId],
      ...(tags.length > 2 ? [`${tags.length} kural`] : tags),
      moves(moveCount)
    ].join(' · ');
  },
  customTitle: (fromEditor) => (fromEditor ? 'Senin bulmacan' : 'Paylaşılan bulmaca'),
  /** The rules a custom puzzle uses; past two, just how many. */
  customSubtitle: (rules, moveCount) => {
    const tags = rules.filter((rule) => rule in ruleTags).map((rule) => ruleTags[rule]);
    return [...(tags.length > 2 ? [`${tags.length} kural`] : tags), moves(moveCount)].join(' · ');
  },
  backToEditor: 'Atölyeye dön',

  // The puzzle editor
  editorUndoLimit: (limit) => (limit === null ? 'Sınırsız' : `${limit}`),
  editorColorCount: (count) => `${count} renk`,
  editorSwatch: (color, count, capacity) => `Renk ${color + 1}: ${count}/${capacity} birim`,
  editorProblem: ({ code, count, tube }, capacity) =>
    ({
      tooFewColors: 'En az iki renk koy.',
      colorCount: `Her renkten ${capacity} birim olmalı; birinde ${count} var (kırmızı işaretli).`,
      lockKeyMissing: `${tube + 1}. tüpün kilit rengi tahtada yok.`,
      lockKeyInside: `${tube + 1}. tüpün kilit rengi kendi içinde; o renk hiç tamamlanamaz.`,
      alreadySolved: 'Bu tahta zaten çözülmüş; renkleri karıştır.'
    })[code],
  editorChecking: 'Çözüm aranıyor…',
  editorSolvable: ({ moves, proven }) =>
    proven
      ? `Çözülebilir · en az ${moves} hamle`
      : `Çözülebilir · bulunan en kısa çözüm ${moves} hamle`,
  editorUnsolvable: 'Çözüm bulunamadı. Boş tüp eklemeyi ya da renkleri değiştirmeyi dene.',
  editorShareTitle: 'Wasorty bulmacam',
  editorLinkCopied: 'Bağlantı kopyalandı ✓',
  editorImportFailed: 'Bu bir bulmaca kodu değil. Kodu ya da bağlantıyı kontrol et.',
  editorImported: 'Bulmaca yüklendi.',
  sharedPuzzleInvalid: 'Bu bulmaca bağlantısı bozuk.',
  editorCardTitle: 'Bulmaca atölyesi',
  editorCardText: 'Kendi bulmacanı yap, kodla paylaş',
  editorCardAction: 'Aç',
  editorButton: 'Atölye',
  levelsButton: 'Seviyeler',
  ruleName: (rule) => ruleNames[rule],
  ruleText: (rule, settings) => ruleTexts[rule](settings),

  // The toolbar
  /** The undos left on the undo button: none for no limit, spare ones after a plus. */
  undoCount: (undosLeft, spareUndos) =>
    // One number: the undos left in the level and the spare ones come to what can be taken back.
    undosLeft === null ? null : String(undosLeft + spareUndos),
  undoLabel: (undosLeft, spareUndos) =>
    undosLeft === null
      ? 'Geri al'
      : `Geri al: bu seviyede ${undosLeft} hak` +
        (spareUndos > 0 ? `, ${spareUndos} ekstra geri alma` : ''),
  hintLabel: (hints) => `İpucu: ${hints} hakkın var`,
  spareUndoUsed: (left) => `Ekstra geri alma kullandın; ${left} kaldı.`,
  noHints: 'İpucu hakkın kalmadı. Günün bulmacasını çözünce 1 ipucu kazanırsın.',
  hintMove: (from, to) => `${from + 1}. tüpten ${to + 1}. tüpe dök. (İpucu +1 hamle)`,
  hintDeadEnd: 'Buradan çözüm yok. Birkaç hamle geri al; ipucu hakkın gitmedi.',
  hintDeadEndNoUndo: 'Buradan çözüm yok ve geri alma hakkın bitti. Baştan başla.',

  // The win dialog
  winTitle: (stars) => winTitles[stars],
  starsLabel: (stars) => `3 yıldızdan ${stars}`,
  yourMoves: 'Hamlen',
  fewestMoves: (proven) => (proven ? 'En az' : 'En kısa bulunan'),
  stageOpened: (round, name) => `Yeni bölüm açıldı: ${round} · ${name}!`,
  // More of a solved section (practice): a new puzzle like its levels, that counts for nothing.
  practiceUnlocked: (name) => `${name} bitti! Benzerlerini seviye listesinden oynayabilirsin.`,
  practiceTile: 'Benzeri',
  practiceTileLabel: (name) => `${name}: benzer bir bulmaca oyna`,
  practiceTitle: (name) => `Benzeri · ${name}`,
  practiceNext: 'Bir tane daha',
  earnedUndo: '+1 ekstra geri alma',
  newsDailyRules:
    'Yenilik: günün bulmacasında artık özel kurallar da var. Bugünün bulmacası da değişti, eski sonuçların duruyor.',
  rewardHints: (count) => `+${count} ipucu`,
  rewardUndos: (count) => `+${count} ekstra geri alma`,
  rewardTube: 'Fazladan bir boş tüp eklendi.',
  tubeAlreadyAdded: 'Bu seviyenin fazladan tüpü zaten eklendi.',
  earnedHint: 'Günün bulmacası: +1 ipucu!',
  attemptsTitle: 'Son denemeler',
  attemptMoves: (moves) => `${moves} hamle`,
  replay: 'Tekrar et',
  nextLevel: 'Sonraki seviye',
  backToLevels: 'Devam et',

  // The rules dialog: new rules as a level starts, or every rule of the level from (i)
  newRulesTitle: (count) => (count > 1 ? 'Yeni kurallar' : 'Yeni kural'),
  gotIt: 'Anladım',
  close: 'Kapat',
  rulesHeading: 'Kurallar',
  starsHeading: 'Yıldızlar',
  starRule: (stars, limits) =>
    [
      `${limits.one} hamleden fazla`,
      `${limits.one} hamleye kadar`,
      `${limits.two} hamleye kadar`,
      `${limits.three} hamleye kadar`
    ][stars],
  starRuleMore: (limit) => `${limit} hamleden fazla`,
  fewestPending: 'En az hamle hesaplanıyor…',
  suppliesHeading: 'Hakların',
  undoSupply: (undoLimit, undosLeft) =>
    undoLimit === null
      ? 'Bu seviyede geri alma sınırsız.'
      : `Bu seviyede ${undoLimit} geri alma hakkından ${undosLeft} tanesi kaldı.`,
  spareUndoSupply: (count, max) =>
    `${count} ekstra geri alman var (en fazla ${max} birikir). Bir seviyeyi ilk kez 3 yıldızla ` +
    'geçtikçe 1 tane daha kazanırsın.',
  hintSupply: (count) =>
    `${count} ipucun var. Her ipucu hamle sayına 1 ekler; geri alınca harcanan ipucu geri ` +
    'gelmez. Günün bulmacasını çözünce 1 tane daha kazanırsın.',
  noAttempts: 'Bu seviyeyi henüz çözmedin.',

  // The level list
  dailyCardTitle: 'Günün bulmacası',
  dailyCardDate: (date) => dayAndMonth.format(date),
  dailyCardAction: (solved) => (solved ? 'Çözüldü ✓' : 'Oyna'),
  stageDetail: (stageId, undoLimit) =>
    `${stageRules[stageId]} · ${undoLimit === null ? 'sınırsız' : undoLimit} geri alma`,
  chapterProgress: (solved, total) => `${solved}/${total}`,
  // Copying a result
  copyFailed: 'Kopyalanamadı. Kodu bir yere not al.',

  // The account
  accountSignedIn: 'Giriş yaptın',
  accountSignedInAs: (name) => `${name} olarak giriş yaptın`,
  accountSignedOut:
    'İlerlemen bu cihazda duruyor. Giriş yaparsan hesabında saklanır, diğer cihazlarında da gelir.',
  accountSyncStatus: (status) =>
    ({
      idle: '',
      syncing: 'Eşitleniyor…',
      synced: 'Eşitlendi ✓',
      failed: 'Eşitlenemedi, biraz sonra tekrar denenecek.'
    })[status],
  accountNeedsName: 'Herkese görünecek bir kullanıcı adı seç.',
  usernameInvalid: '3–20 karakter: harf, rakam ve alt çizgi.',
  usernameTaken: 'Bu kullanıcı adı alınmış, başka bir tane dene.',
  usernameFailed: 'Kullanıcı adı kaydedilemedi. Bağlantını kontrol et.',
  accountError: (code) =>
    ({
      'auth/popup-blocked':
        'Giriş penceresi engellendi. Tarayıcının açılır pencere iznini kontrol et.',
      'auth/network-request-failed': 'Bağlantı kurulamadı. İnternetini kontrol et.',
      'auth/unauthorized-domain': 'Bu adres için giriş açılmamış.',
      'invalid-credential': 'Giriş doğrulanamadı, tekrar dene.',
      'auth/invalid-credential': 'Giriş doğrulanamadı, tekrar dene.',
      'auth/operation-not-allowed': 'Bu giriş yöntemi henüz açılmamış.',
      'provider-unavailable': 'Bu giriş yöntemi bu sürümde yok.',
      ERR_REQUEST_UNKNOWN: 'Apple giriş yapamadı. Bu uygulama için “Apple ile giriş” açık mı?',
      network: 'Sunucuya ulaşılamadı. İnternetini kontrol et.',
      'delete-failed': 'Hesap silinemedi, tekrar dene.'
    })[code] ?? 'Bir şeyler ters gitti, tekrar dene.',
  accountDeleteConfirm:
    'Hesabın ve hesapta saklanan her şey silinsin mi? Bu cihazdaki ilerlemen kalır.',
  cloudProgressLoaded: (solved) => `Hesabından ilerleme yüklendi: ${solved} seviye çözülmüş.`,

  // The end of the game
  coffee: '☕ Bana bir kahve ısmarla',
  finishGame: 'Bitir',
  shareFinishText: (stars, max) =>
    `Wasorty · ${max / 3} seviyenin hepsini bitirdim! ⭐ ${stars}/${max}`,
  finishTitle: 'Başardın!',
  finishText: (total) => `${total} seviyenin hepsini bitirdin.`,
  finishStars: 'Yıldız',
  finishPerfect: 'Tam yıldızlı seviye',
  finishShare: 'Paylaş',
  finishLevels: 'Seviyeler',
  finishedCardTitle: 'Tamamlandı',
  finishedCardText: (count) => `${count} seviyenin hepsini bitirdin`,
  finishedCardAction: 'Aç',

  // Sharing a result
  shareResult: 'Sonucu paylaş',
  shareCopied: 'Kopyalandı ✓',
  shareStars: (stars) => '⭐'.repeat(stars) + '☆'.repeat(3 - stars),
  shareLevelText: (level, stars, moves, fewest) =>
    `Wasorty · Seviye ${level} ${tr.shareStars(stars)}\n${moves} hamle (en az ${fewest})`,
  shareDailyText: (date, stars, moves, seconds, streak) =>
    `Wasorty · Günün bulmacası, ${dayAndMonth.format(date)} ${tr.shareStars(stars)}\n` +
    `${moves} hamle · ${duration(seconds)}` +
    (streak >= 2 ? ` · 🔥 ${streak} gün` : ''),

  // Watching the solution
  watchSolution: 'Çözümü izle',
  watchPreparing: 'Çözüm hazırlanıyor…',
  watchStep: (done, total) => `Çözümü izliyorsun · ${done}/${total} · dokun`,
  watchTapToStart: 'Çözüm adım adım gösterilecek: tüplerin üstüne dokundukça ilerler.',
  watchNoUndo: 'Çözümü izlerken geri alamazsın.',
  watchNoHint: 'Çözümü izlerken ipucu gerekmez.',
  watchDone: 'Şimdi sen dene: 3 yıldız artık senin!',
  watchFailed: 'Bu seviyenin çözümü şu an gösterilemiyor.',

  // The daily leaderboard
  leaderboardLoading: 'Sıralama yükleniyor…',
  dailyToday: (moves, seconds, score) =>
    `Bugün: ${moves} hamle · ${duration(seconds)}${score === undefined ? '' : ` · ${score} puan`}`,
  dailyNotSolved: 'Bugünkü bulmacayı henüz çözmedin.',
  playDaily: 'Günün bulmacasını oyna',
  dailyStreak: (days) => `🔥 ${days} gün üst üste`,
  dailyStreakNote: (days) => `🔥 ${days} gün üst üste çözdün!`,
  dailyResult: (moves, seconds) => `${moves} hamle · ${duration(seconds)}`,
  leaderboardTop: 'Bugünün en iyileri',
  leaderboardFailed: 'Sıralama yüklenemedi. Bağlantını kontrol et.',
  leaderboardSignIn: 'Sıralamaya girmek için Google ile giriş yap.',
  leaderboardNeedsName: 'Sıralamaya girmek için bir kullanıcı adı seç.',
  signInToRank: 'Giriş yap',
  pickUsername: 'Kullanıcı adı seç',
  leaderboardSending: 'Sonucun sıralamaya gönderiliyor…',
  leaderboardMyRank: (rank) => `Sıran: ${rank}.`,
  leaderboardHow:
    'Puan: en az hamleyle çözersen 1000. Fazla hamle ve uzun süre puanı düşürür; ipucu hamle sayılır.',
  points: (score) => `${score} puan`,
  leaderboardEmpty: 'Bugün henüz kimse sıralamaya girmedi.',
  save: 'Kaydet',
  dailyHistory: 'Son günlerin',
  dailyNoHistory: 'Henüz günün bulmacasını çözmedin.',
  leaderboardLocalOnly: 'Her günün ilk çözümün sayılır.',
  dailyDate: (day) => dayAndMonth.format(new Date(`${day}T12:00:00`)),
  duration,

  levelTileLabel: (level, state, stars) =>
    ({
      solved: `Seviye ${level}, çözüldü${stars > 0 ? `, ${stars} yıldız` : ''}`,
      open: `Seviye ${level}`,
      locked: `Seviye ${level}, kilitli`
    })[state]
};
