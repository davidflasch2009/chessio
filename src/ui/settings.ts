import { reportsAsText } from '../core/reports'
import { APPEARANCES } from '../core/state'
import { BackupError, createBackup, parseBackup } from '../storage/backup'
import type { App, Screen } from './app'
import { setAppearance } from './appearance'
import { button, confirmDialog, h, toast } from './dom'
import { levelChoice } from './game'
import { copyText, header, pathText, segmented } from './parts'
import { count } from './training'

export const SOURCE_URL = 'https://github.com/davidflasch2009/chessio'

export class SettingsScreen implements Screen {
  readonly element: HTMLElement
  private readonly reports = h('div', {})

  constructor(private readonly app: App) {
    const { store } = app
    const { settings } = store
    const name = h('input', {
      type: 'text',
      id: 'username',
      value: settings.username,
      autocomplete: 'off',
      autocapitalize: 'none',
      spellcheck: 'false',
      onchange: () => store.saveSettings({ username: name.value.trim() }),
    })
    this.drawReports()
    this.element = h(
      'main',
      { class: 'screen page' },
      header('Einstellungen', () => app.go('#/')),
      h(
        'div',
        { class: 'content' },
        h('h2', {}, 'Aussehen'),
        segmented('Aussehen', APPEARANCES, settings.appearance, (appearance) => {
          store.saveSettings({ appearance })
          setAppearance(appearance)
        }),
        h('h2', {}, 'Training'),
        h(
          'div',
          { class: 'group' },
          toggle('Selbst weiter', 'Der Gegner zieht erst, wenn du tippst.', settings.selfPaced, (selfPaced) => store.saveSettings({ selfPaced })),
          toggle('Ton', 'Kurze Töne bei Zügen und Ergebnissen.', settings.sound, (sound) => {
            store.saveSettings({ sound })
            app.sounds.play('good')
          }),
        ),
        h('h2', {}, 'Stärke des Bots'),
        levelChoice(app),
        h('h2', {}, h('label', { for: 'username' }, 'Benutzername auf chess.com')),
        name,
        h('p', { class: 'soft small' }, 'Nur für den Import deiner Partien.'),
        h('h2', {}, 'Backup'),
        h(
          'p',
          { class: 'soft' },
          settings.lastExportAt
            ? `Zuletzt gesichert am ${new Date(settings.lastExportAt).toLocaleDateString('de-DE')}.`
            : 'Noch nie gesichert. Dein Fortschritt liegt nur auf diesem Gerät.',
        ),
        h('div', { class: 'buttons' }, button('Backup importieren', () => this.pickFile()), button('Backup exportieren', () => void this.exportBackup(), { class: 'primary' })),
        h('h2', {}, 'Meldungen'),
        this.reports,
        h('h2', {}, 'Info'),
        button('Über Chessio und Lizenzen', () => app.go('#/info'), { class: 'wide' }),
      ),
    )
  }

  private drawReports(): void {
    const list = [...this.app.store.reports.values()].sort((a, b) => b.createdAt - a.createdAt)
    if (!list.length) {
      this.reports.replaceChildren(h('p', { class: 'soft' }, 'Keine. Über „Stimmt nicht“ an einer Erklärung kannst du Fehler melden.'))
      return
    }
    this.reports.replaceChildren(
      ...list.map((report) =>
        h(
          'div',
          { class: 'report' },
          h('p', { class: 'small soft' }, `${new Date(report.createdAt).toLocaleDateString('de-DE')}, ${pathText(report.path)}`),
          h('p', {}, `${report.move}: ${report.note || 'ohne Notiz'}`),
          h(
            'button',
            {
              type: 'button',
              class: 'text-button quiet',
              onclick: () => {
                this.app.store.deleteReport(report.id)
                this.drawReports()
              },
            },
            'Löschen',
          ),
        ),
      ),
      h(
        'div',
        { class: 'buttons' },
        button('Als Text kopieren', () => void copyText(reportsAsText(list))),
        button('Teilen', () => void shareText(reportsAsText(list)), { class: 'primary' }),
      ),
    )
  }

  private async exportBackup(): Promise<void> {
    const { store } = this.app
    const now = new Date()
    const data = store.snapshot()
    data.settings.lastExportAt = now.getTime()
    const { name, text } = createBackup(data, now)
    const file = new File([text], name, { type: 'application/json' })
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] })
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
        download(file)
      }
    } else download(file)
    store.saveSettings({ lastExportAt: now.getTime() })
    toast('Backup erstellt')
  }

  private pickFile(): void {
    const input = h('input', { type: 'file', accept: '.json,application/json' })
    input.addEventListener('change', () => {
      const file = input.files?.[0]
      if (file) void this.importBackup(file)
    })
    input.click()
  }

  private async importBackup(file: File): Promise<void> {
    try {
      const { data, exportedAt } = parseBackup(await file.text())
      const passed = data.units.filter((u) => u.passedAt).length
      const date = exportedAt ? new Date(exportedAt).toLocaleString('de-DE') : 'unbekannt'
      const ok = await confirmDialog(
        'Backup einspielen?',
        [
          `Gesichert am: ${date}`,
          `Geschaffte Einheiten: ${passed}`,
          `Gelernte Stellungen: ${data.cards.length}`,
          `Partien: ${data.games.length}`,
          `Meldungen: ${data.reports.length}`,
          '',
          'Dein jetziger Stand auf diesem Gerät wird ersetzt.',
        ].join('\n'),
        'Ersetzen',
      )
      if (!ok) return
      await this.app.store.replaceAll(data)
      setAppearance(data.settings.appearance)
      this.app.resetChangedCards()
      toast('Backup eingespielt')
      this.app.go('#/')
    } catch (error) {
      toast(error instanceof BackupError ? error.message : 'Das hat nicht geklappt. Dein Stand ist unverändert.')
    }
  }
}

function toggle(label: string, note: string, value: boolean, onChange: (value: boolean) => void): HTMLElement {
  const box = h('input', { type: 'checkbox', role: 'switch', checked: value, onchange: () => onChange(box.checked) })
  return h('label', { class: 'row toggle' }, h('span', {}, label, h('span', { class: 'soft small' }, note)), box)
}

function download(file: File): void {
  const url = URL.createObjectURL(file)
  h('a', { href: url, download: file.name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

async function shareText(text: string): Promise<void> {
  if (!navigator.share) return copyText(text)
  try {
    await navigator.share({ text })
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'AbortError')) await copyText(text)
  }
}

export class InfoScreen implements Screen {
  readonly element: HTMLElement

  constructor(app: App) {
    const link = (label: string, href: string) => h('a', { href, target: '_blank', rel: 'noopener' }, label)
    const { chapters } = app.index.course
    const units = chapters.reduce((sum, c) => sum + c.units.length, 0)
    this.element = h(
      'main',
      { class: 'screen page' },
      header('Info', () => app.go('#/einstellungen')),
      h(
        'div',
        { class: 'content' },
        h('p', {}, `Chessio ${__APP_VERSION__} ist ein Eröffnungstrainer für die Italienische Partie: ${count(chapters.length, 'Kapitel', 'Kapitel')} mit ${units} Einheiten.`),
        h('h2', {}, 'Woher die Daten kommen'),
        h('p', {}, 'Die Häufigkeiten der Züge stammen aus der offenen Datenbank von Lichess (Blitz und Rapid, Wertung unter 1400). Die Bewertungen hat Stockfish berechnet. Die Erklärungen hat eine KI geschrieben, jede konkrete Aussage wurde am Brett oder mit Stockfish geprüft.'),
        h('h2', {}, 'Lizenz'),
        h('p', {}, 'Chessio ist freie Software unter der GNU General Public License, Version 3 oder neuer (GPL-3.0-or-later). Du darfst sie nutzen, verändern und weitergeben. Es gibt keine Gewährleistung.'),
        h('p', {}, link('Quellcode von Chessio', SOURCE_URL)),
        h('h2', {}, 'Verwendete Software'),
        h(
          'ul',
          {},
          h('li', {}, link('Stockfish.js 19', 'https://github.com/nmrugg/stockfish.js'), ', GPL-3.0'),
          h('li', {}, link('Stockfish', 'https://github.com/official-stockfish/Stockfish'), ', GPL-3.0'),
          h('li', {}, link('Chessground', 'https://github.com/lichess-org/chessground'), ', GPL-3.0-or-later'),
          h('li', {}, 'Figuren ', link('„Merida“ von Armando Hernandez Marroquin', 'https://github.com/lichess-org/lila/tree/master/public/piece/merida'), ', GPL-2.0-or-later, ohne Verlauf'),
          h('li', {}, link('chess.js', 'https://github.com/jhlywa/chess.js'), ', BSD-2-Clause'),
          h('li', {}, link('ts-fsrs', 'https://github.com/open-spaced-repetition/ts-fsrs'), ', MIT'),
          h('li', {}, link('idb', 'https://github.com/jakearchibald/idb'), ', ISC'),
        ),
        h('p', {}, link('Voller Lizenztext', `${import.meta.env.BASE_URL}LICENSE.txt`)),
      ),
    )
  }
}
