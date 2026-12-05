/**
 * Utilidades do YouTube sem dependência de servidor — podem ser importadas
 * tanto pelas rotas /api quanto por componentes 'use client'.
 */

declare global {
  interface Window { YT?: any; onYouTubeIframeAPIReady?: () => void }
}

/** Aceita o ID puro ou as URLs usuais (watch?v=, youtu.be/, embed/, shorts/, live/). */
export function parseYouTubeId(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const raw = input.trim()
  if (/^[A-Za-z0-9_-]{11}$/.test(raw)) return raw
  let url: URL
  try { url = new URL(raw) } catch { return null }
  const host = url.hostname.replace(/^www\.|^m\./, '')
  let id: string | null = null
  if (host === 'youtu.be') id = url.pathname.split('/')[1] || null
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') id = url.searchParams.get('v')
    else {
      const m = url.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?]+)/)
      id = m ? m[1] : null
    }
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null
}

/** Carrega a IFrame Player API uma única vez. Só no navegador. */
export function loadYouTubeApi(): Promise<any> {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  return new Promise(resolve => {
    const previous = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => { previous?.(); resolve(window.YT) }
    if (!document.getElementById('yt-iframe-api')) {
      const s = document.createElement('script')
      s.id = 'yt-iframe-api'
      s.src = 'https://www.youtube.com/iframe_api'
      document.head.appendChild(s)
    }
  })
}
