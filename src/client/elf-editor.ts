import { hairColor, skinColor } from '../faces/head.ts'
import type { Elf } from '../game/player.ts'
import {
  defaults,
  displayName,
  nameLimit,
  names,
  styles,
  traits,
  type Profile,
  type Trait,
} from '../game/profile.ts'
import type { Models } from '../models.ts'
import { elfPortrait } from './elf-portrait.ts'
import { colors, el } from './signs.ts'
import { savedElf, saveElf } from './wardrobe.ts'

const labels: Record<Trait, string> = {
  hair: 'Hair style',
  dye: 'Hair color',
  glasses: 'Glasses',
  detail: 'Details',
  color: 'Clothes',
  skin: 'Skin',
  face: 'Face',
  ears: 'Ears',
}

export function elfEditor(saved: (profile: Profile, stored: boolean) => void) {
  const dialog = el<HTMLDialogElement>('#elf-editor')
  const input = el<HTMLInputElement>('#elf-name')
  const error = el('#elf-error')
  const zoom = el<HTMLButtonElement>('#elf-zoom')
  let models: Models | undefined
  let portrait: ReturnType<typeof elfPortrait> | undefined
  let draft: Profile
  let automatic = true
  input.maxLength = nameLimit

  const controls = traits.map((trait, i) => {
    const row = document.createElement('div')
    const label = labels[trait]
    row.className = 'elf-trait'
    row.dataset.trait = trait
    row.innerHTML = '<span>' + label + '</span>'
    const value = document.createElement('output')
    value.setAttribute('aria-label', label)
    function arrow(direction: number) {
      const button = document.createElement('button')
      button.type = 'button'
      button.setAttribute(
        'aria-label',
        (direction > 0 ? 'Next ' : 'Previous ') + label.toLowerCase(),
      )
      button.onclick = () => {
        const count = styles[trait].length
        draft[trait] = (draft[trait] + count + direction) % count
        update()
      }
      return button
    }
    row.append(arrow(-1), value, arrow(1))
    el(i < 4 ? '#elf-left' : '#elf-right').append(row)
    return () => {
      const index = draft[trait]
      value.value = styles[trait][index]
      const tint = trait === 'dye' ? hairColor(index) : trait === 'skin' ? skinColor(index) : null
      if (trait === 'color') value.style.setProperty('--tint', colors[index])
      if (tint) value.style.setProperty('--tint', '#' + tint.getHexString())
    }
  })
  function update() {
    if (automatic) input.value = names[draft.color]
    for (const show of controls) show()
  }

  input.onfocus = () => {
    if (automatic) input.value = ''
  }
  input.oninput = () => {
    automatic = !input.value.trim()
    input.removeAttribute('aria-invalid')
    error.hidden = true
  }
  input.onblur = () => {
    if (automatic) input.value = names[draft.color]
  }
  el('#elf-shuffle').onclick = () => {
    for (const key of traits) draft[key] = Math.floor(Math.random() * styles[key].length)
    update()
  }
  el('#elf-close').onclick = () => dialog.close()
  input.form!.onsubmit = (event) => {
    event.preventDefault()
    const name = automatic ? names[draft.color] : displayName(input.value)
    if (!name) {
      error.hidden = false
      error.textContent = 'Start with a letter or number. Use letters, numbers, spaces or . _ ’ -'
      input.setAttribute('aria-invalid', 'true')
      input.focus()
      return
    }
    const profile = { ...draft, name }
    dialog.close()
    saved(profile, saveElf(profile))
  }
  return {
    dialog,
    // Editing and saving can start while the meshes are downloading.
    load(loaded: Models) {
      models = loaded
    },
    show(player: Elf) {
      draft = { ...(player.profile ?? savedElf() ?? defaults[player.i]) }
      automatic = draft.name === names[draft.color]
      input.value = draft.name
      input.removeAttribute('aria-invalid')
      error.hidden = true
      update()
      dialog.showModal()
      zoom.disabled = !models
      portrait?.reset()
    },
    draw(time: number, dt: number) {
      if (!dialog.open || !models) return
      if (!portrait) {
        portrait = elfPortrait(el('#elf-portrait'), models)
        portrait.reset()
        zoom.disabled = false
      }
      portrait.draw(draft, time, dt)
    },
  }
}
