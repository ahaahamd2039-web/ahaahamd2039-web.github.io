// 初回描画前に、保存済みの表示テーマを <html data-theme> へ反映する（ちらつき防止）。
// インラインスクリプトではなく同一オリジンの外部ファイルにして、CSP（script-src 'self'）でも動作させる。
// キーと値は src/ui/theme/theme.ts と同じ。'system' は属性を付けず、CSSの prefers-color-scheme に任せる。
;(function () {
  try {
    var value = window.localStorage.getItem('doujin-shopping-theme')
    if (value === 'light' || value === 'dark') {
      document.documentElement.setAttribute('data-theme', value)
    }
  } catch (error) {
    // localStorage が使えない場合は既定（端末設定に従う）のまま
  }
})()
