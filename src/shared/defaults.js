(() => {
  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  const GCS = (root.GCS = root.GCS || {});

  const DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    theme: 'aubergine', // 'aubergine' | 'dark' | 'midnight' | 'minimal'
    compactMode: true,
    sendBehavior: 'cmd_enter', // 'cmd_enter' | 'enter'
    shortcutsEnabled: true,
    markdownEnabled: true,
    unreadHighlightEnabled: true,
    unreadFilterEnabled: true,
    threadResizeEnabled: true,
    threadWidth: 440,
    tabUnreadBadgeEnabled: true,
  });

  const THEMES = Object.freeze([
    {
      id: 'aubergine',
      name: 'Aubergine',
      description: '定番の紫サイドバー＋ライト本文',
      sidebar: '#3F0E40',
      surface: '#FFFFFF',
      accent: '#1264A3',
    },
    {
      id: 'dark',
      name: 'Slack Dark',
      description: '目に優しいダーク基調',
      sidebar: '#19171D',
      surface: '#1A1D21',
      accent: '#1D9BD1',
    },
    {
      id: 'midnight',
      name: 'Midnight',
      description: '深めのネイビー＋高コントラスト',
      sidebar: '#0F172A',
      surface: '#111827',
      accent: '#38BDF8',
    },
    {
      id: 'minimal',
      name: 'Minimal',
      description: 'Google Chat配色ベース＋間隔・書式調整',
      sidebar: '#F4F5F7',
      surface: '#FFFFFF',
      accent: '#1264A3',
    },
  ]);

  const SHORTCUTS_HELP = Object.freeze([
    { keys: 'Cmd / Ctrl + K', label: 'クイックスイッチャーを開く（スペース / DM を即検索）' },
    { keys: 'Alt + ↑ / ↓', label: '前 / 次の会話へ移動' },
    { keys: 'Alt + Shift + ↑ / ↓', label: '前 / 次の未読会話へ移動' },
    { keys: '↑（入力欄が空の時）', label: '自分の直前メッセージを編集' },
    { keys: 'Enter / Cmd+Enter', label: '改行 / 送信（送信挙動が Cmd+Enter の時）' },
    { keys: 'Cmd / Ctrl + E', label: '選択テキストを `インラインコード` で囲む' },
    { keys: 'Cmd / Ctrl + Shift + C', label: '選択テキストを ```コードブロック``` で囲む' },
    { keys: 'Cmd / Ctrl + Shift + 9', label: '選択テキストに > 引用を付与' },
    { keys: 'Cmd / Ctrl + Shift + \\', label: 'サイドバーの開閉トグル' },
    { keys: 'Cmd / Ctrl + /', label: 'このショートカット一覧を表示' },
    { keys: 'Esc', label: 'モーダル・スレッドパネルを閉じる' },
  ]);

  const MSG_PREFIX = 'GCS_SLACKIZE_';

  GCS.DEFAULT_SETTINGS = DEFAULT_SETTINGS;
  GCS.THEMES = THEMES;
  GCS.SHORTCUTS_HELP = SHORTCUTS_HELP;
  GCS.MSG_PREFIX = MSG_PREFIX;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      DEFAULT_SETTINGS,
      THEMES,
      SHORTCUTS_HELP,
      MSG_PREFIX,
    };
  }
})();
