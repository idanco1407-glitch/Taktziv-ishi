export type ThemePref = 'system' | 'dark' | 'light'

export const getTheme = (): ThemePref => (localStorage.getItem('theme') as ThemePref) ?? 'system'

export function applyTheme(pref: ThemePref = getTheme()) {
  localStorage.setItem('theme', pref)
  const dark = pref === 'dark' || (pref === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#111418' : '#f6f7f9')
}

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (getTheme() === 'system') applyTheme('system')
})
