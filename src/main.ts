import { shuffleCarols, type Carol } from './game/carols.ts'
import { indoors } from './game/interior.ts'
import { neutralAngle, minAngle, maxAngle } from './game/bow.ts'
import { Anticipation, practice } from './client/duel.ts'
import { combatNear, guarding, practiceKits, trials } from './game/duel.ts'
import { carried, carriedSaw } from './game/cannon-body.ts'
import * as T from 'three'
import { Session } from './coop/session.ts'
import { analytics } from './client/analytics.ts'
import { paintLoading } from './client/paint-loading.ts'
import { reservationSeconds } from './coop/reopen.ts'
import './hud.css'
import { difficultyTuner } from './client/tuner.ts'
import './client/install.ts'
import { clamp, diff, dist } from './game/geometry.ts'
import { isToolWeapon, shotTargets } from './game/damage.ts'
import { driver } from './game/hauling.ts'
import { horsePress, target, toolSite } from './game/interaction.ts'
import { riderSlot, unnamedHorse, type HorseSlot } from './game/mounts.ts'
import { canCast } from './game/machine.ts'
import { sawWork } from './game/saw.ts'
import { isHandheldGear } from './game/items.ts'
import { canRestart, live, ended, online, type World } from './game/world.ts'
import { trapped, type Action, type Elf } from './game/player.ts'
import { tune } from './game/rules.ts'
import { selectValley, spawn } from './game/yard.ts'
import { valley } from './game/terrain.ts'
import { isMapSeed, randomMapSeed } from './game/map-seed.ts'
import { createHud, el } from './client/hud.ts'
import { voiceChat } from './client/voice.ts'
import { listenerView } from './client/spatial.ts'
import { LobbyPreview } from './client/lobby.ts'
import { elfEditor } from './client/elf-editor.ts'
import { freeLookTarget, inputCode, layout, movement } from './client/keys.ts'
import { controller, padBindings, withDown, type PadFrame } from './client/gamepad.ts'
import { PadMenu } from './client/gamepad-menu.ts'
import { closeKey } from './client/signs.ts'
import { announceRoom } from './client/host.ts'
import {
  copyInvite,
  destination,
  enterRoom,
  inviteError,
  rememberRoom,
  saveSeat,
} from './client/invite.ts'
import { Prediction } from './client/prediction.ts'
import { Lifts } from './client/lifts.ts'
import { finishWarmup, gameRenderer } from './canvas.ts'
import { timberShock } from './game/timber.ts'
import { defaultPitch, Follow } from './camera.ts'
import { build, loadModels } from './scene.ts'
import { frameCheck } from './frame-check.ts'
import { snowCurtain } from './client/whiteout.ts'
import {
  GraphicsRate,
  graphicsWarning,
  highPixelRatio,
  isSoftwareRenderer,
  rendererName,
} from './graphics.ts'

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const canvas = el<HTMLCanvasElement>('#yard'),
  whiteout = snowCurtain(el('#whiteout')),
  progress = el<HTMLProgressElement>('#load-progress'),
  inviteDialog = el<HTMLDialogElement>('#invite-dialog'),
  solo = el<HTMLDialogElement>('#solo'),
  restart = el<HTMLDialogElement>('#restart-game'),
  about = el<HTMLDialogElement>('#about'),
  invite = el<HTMLButtonElement>('#invite'),
  retry = el<HTMLButtonElement>('#retry'),
  interruption = el('#interrupted')
const follow = new Follow(),
  camera = follow.camera,
  ears = new T.Matrix4()
const lowPreference = 'santa-survivor:low-graphics'
const rate = new GraphicsRate()
let watchWelcome = false
const graphics = {
  low: false,
  choose(low: boolean) {
    watchWelcome = false
    // Only remember an explicit choice. Enabling acceleration and relaunching
    // the browser should restore High after an automatic fallback.
    try {
      if (low) localStorage.setItem(lowPreference, 'yes')
      else localStorage.removeItem(lowPreference)
    } catch {
      // A private window can still change quality for this game.
    }
    selectGraphics(low)
  },
}
const voice = voiceChat((message) => toast(message))
const hud = createHud(camera, press, menuChanged, graphics, voice.speaking, (profile) =>
  art.portraits.still(profile),
)
const { toast } = hud
let renderer: T.WebGLRenderer
let check: ReturnType<typeof frameCheck> | undefined
function resize() {
  rate.reset()
  renderer.setPixelRatio(
    graphics.low ? rate.lowPixelRatio(innerWidth, innerHeight) : highPixelRatio(),
  )
  renderer.setSize(innerWidth, innerHeight)
  follow.resize(innerWidth, innerHeight)
}
function selectGraphics(low: boolean) {
  if (low === graphics.low) return
  graphics.low = low
  el('#low-graphics').hidden = !low
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-graphics]'))
    button.setAttribute('aria-pressed', String((button.dataset.graphics === 'low') === low))
  resize()
  check?.restart()
  if (yardReady) void applyGraphics()
}
async function applyGraphics() {
  try {
    await art.setLow(graphics.low)
  } catch (error) {
    // The optional chunk can disappear during a deployment. Leave the room
    // and High renderer usable if the first attempt to load it fails.
    console.warn('Could not load Low graphics', error)
    if (graphics.low) {
      graphics.choose(false)
      toast('Low mode unavailable · Reload the game to retry')
    }
  }
}
function warn(issue: 'software' | 'slow') {
  watchWelcome = false
  selectGraphics(true)
  const panel = graphicsWarning(issue, graphics)
  if (check) check.panel.prepend(panel)
  else document.body.append(panel)
}
let room: Session | undefined, state: World | undefined, art: Awaited<ReturnType<typeof build>>
let preview: LobbyPreview | undefined
let yardReady = false
let waitingForView = false
const interactive = () => (connected && yardReady) || !!preview
let last = performance.now(),
  received = 0,
  seq = 0,
  sent = 0,
  sentYaw = 0,
  connected = false,
  round = -2
let anticipation = new Anticipation()
const drill = practice((m) => room?.send('practice', { ...m, round }))
let prediction: Prediction
let fadeUntil = 0,
  readyAt = 0
function blackScreen() {
  const shade = document.createElement('div')
  shade.style.cssText = 'position:fixed;inset:0;background:black;z-index:100'
  document.body.append(shade)
  return shade
}
function crossThreshold(bedtime = false) {
  if (!bedtime) art.door()
  if (reducedMotion.matches) return
  // Hold the old lens through the fade out. Switch under solid black, then
  // bring up the room or the first beat of the scorecard.
  const now = performance.now()
  const out = bedtime ? 590 : 170
  const reveal = bedtime ? tune.bedtimeMs : out + 65
  const duration = reveal + (bedtime ? 750 : 240)
  readyAt = now + reveal
  fadeUntil = bedtime ? readyAt : now + out + 16
  const shade = blackScreen()
  const fade = shade.animate(
    [
      { opacity: 0 },
      { opacity: 1, offset: out / duration },
      { opacity: 1, offset: reveal / duration },
      { opacity: 0 },
    ],
    duration,
  )
  fade.onfinish = () => shade.remove()
}
let lifts: Lifts
let turnToLoad = 0
const keys = new Set<string>()
const sawKeys = new Set<string>()
const padMenu = new PadMenu()
let padMove = { x: 0, y: 0 },
  padUse = false,
  padConnected = false
function resetPad() {
  controller.reset()
  padMenu.clear()
  if (layout !== 'Controller') padConnected = false
  padMove = { x: 0, y: 0 }
  padUse = false
}
// Releasing forward keeps steering active on skis or a gliding sled.
let coast = false
function canCoast(s: World, p: Elf, continuing = false) {
  if (p.sled) return s.sleds.some((v) => driver(v) === p.id && (!continuing || v.gliding))
  return (
    p.footwear?.kind === 'skis' &&
    !!p.hp && !p.horse && !p.on && !p.slip &&
    Math.hypot(p.vx, p.vz) > tune.skiGlideMin
  )
}
let drag = false,
  moved = 0,
  dragStarted = 0,
  dragX = 0,
  dragY = 0
const down = (code: string) => Number(keys.has('Key' + code))

type Source = 'mouse' | 'key' | 'pad'
let lookingWith: { source: Source; target: number } | undefined
function startFreeLook(source: Source) {
  if (!state || !live(state) || !aiming()) return false
  const target = freeLookTarget(prediction.local)
  if (target === undefined) return false
  lookingWith ??= { source, target }
  camera.freeLook.active = true
  return true
}
function stopFreeLook(source?: Source) {
  if (source && lookingWith?.source !== source) return
  lookingWith = undefined
  camera.freeLook.active = false
}
let drawingWith: Source | undefined
const nextCarol = shuffleCarols()
let playingWith: { source: Source; id: number; carol: Carol } | undefined
let castingWith: { source: Source; item: number; next: number } | undefined
function stopCasting(source: Source) {
  if (castingWith?.source === source) castingWith = undefined
}
function repeatCast(s: World, p: Elf) {
  if (!castingWith) return
  if (hud.modal || openDialog() || !canCast(p, s) || p.hand?.id !== castingWith.item) {
    castingWith = undefined
    return
  }
  if (s.now < castingWith.next || s.now < p.boostAt + tune.clickDelay) return
  press({ key: 'click', id: s.mill.running!.id })
  castingWith.next = s.now + tune.clickDelay
}
let chopping:
  { source: Source; item: number; site: string; next: number; pending: boolean } | undefined
function stopChopping(source: Source) {
  if (chopping?.source === source) chopping = undefined
}
function stopRecorder(source?: Source) {
  if (!playingWith || (source && playingWith.source !== source)) return
  if (!source && playingWith.source === 'mouse') drag = false
  art.recorder(playingWith.id, 0)
  playingWith = undefined
  send()
}
function bowAngle() {
  return clamp(neutralAngle + defaultPitch - follow.pitch, minAngle, maxAngle)
}
function holdingBow() {
  return room && state && live(state) && state.players[room.sessionId]?.hand?.kind === 'bow'
}
function lower() {
  if (drawingWith) press({ key: 'lower' })
  drawingWith = undefined
}
function loose() {
  if (aiming() && holdingBow()) press({ key: 'loose' })
  else lower()
  drawingWith = undefined
}
function control() {
  if (waitingForView || performance.now() < readyAt) return movement(follow.yaw, 0, 0, false, false)
  const f = down('W') - down('S')
  const r = down('D') - down('A')
  const input = movement(
    follow.yaw,
    f || r ? f : -padMove.y,
    f || r ? r : padMove.x,
    !!(prediction?.local.sled || prediction?.local.horse),
    coast,
  )
  if (playingWith) return { ...input, recorder: playingWith.id, carol: playingWith.carol }
  return holdingBow() ? { ...input, angle: bowAngle() } : input
}
function inControl(s: World) {
  return live(s) || (s.phase === 'waiting' && prediction.local.roaming)
}
function playInSnow() {
  if (!connected || preview || state?.phase !== 'waiting' || hud.modal || openDialog()) return false
  if (!prediction.local.roaming) {
    prediction.local.roaming = true
    send()
  }
  return true
}
function send() {
  if (!room || !state || !connected || !yardReady || !inControl(state)) return
  const msg = {
    ...control(),
    round,
    seq: ++seq,
    useHeld: padUse || keys.has('KeyE'),
  }
  room.send('input', msg)
  sent = performance.now()
  sentYaw = msg.yaw
  prediction.sent(msg)
}
function clear() {
  voice.release()
  coast = false
  stopFreeLook()
  chopping = castingWith = undefined
  stopRecorder()
  lower()
  drag = false
  keys.clear()
  sawKeys.clear()
  resetPad()
  send()
}
type Press = Omit<Action, 'round' | 'seq' | 'yaw'>
function press(action: Press) {
  if (preview) {
    if (action.key === 'difficulty') preview.choose(action.choice)
    if (action.key === 'campaign') preview.chooseDays(action.qty)
    return
  }
  if (
    !room ||
    !state ||
    !connected ||
    !yardReady ||
    !interruption.hidden ||
    (waitingForView && live(state)) ||
    performance.now() < readyAt
  )
    return
  if (action.key === 'ready' && ended(state) && !state.players[room.sessionId]?.ready)
    analytics?.replay()
  if (action.key === 'click' && action.choice === undefined)
    anticipation.begin(
      state,
      state.players[room.sessionId],
      state.now + performance.now() - received,
      follow.yaw,
    )
  room.send('press', {
    ...action,
    ...(action.key === 'e' && horsePress(state, room.sessionId, follow.yaw)),
    ...(holdingBow() ? { angle: bowAngle() } : {}),
    round,
    seq: ++seq,
    yaw: follow.yaw,
  })
}
function aimedSite(s: World, p: Elf) {
  const tool = p.hand?.kind
  if (!isToolWeapon(tool)) return
  const aim = { ...p, yaw: follow.yaw }
  const site = toolSite(aim, target(aim, s))
  if (site && !shotTargets(s, aim, tool).length) return site
}
function startChopping(s: World, p: Elf, source: Source, pending = false) {
  const site = aimedSite(s, p)
  if (!site) return false
  // With a free mouse, allow a drag to begin without swinging the tool.
  const next = s.now + (pending ? 240 : tune.chopDelay)
  chopping = { source, site, item: p.hand!.id, next, pending }
  if (!pending) press({ key: 'click', choice: site })
  return true
}
function repeatChop(s: World, p: Elf) {
  const hold = chopping
  if (!hold) return
  if (
    !live(s) ||
    !aiming() ||
    hold.item !== p.hand?.id ||
    !p.hp ||
    p.slip ||
    p.sled ||
    p.impactAt ||
    indoors(p) ||
    trapped(p, s.now) ||
    guarding(p, s.now) ||
    (hold.pending && (!drag || moved >= 4))
  ) {
    chopping = undefined
    return
  }
  if (s.now < hold.next || s.now < p.chopAt + tune.chopDelay) return
  // Repeat only this site. A foe or another tree moving
  // into focus must never turn a held swing into an unrelated action.
  if (aimedSite(s, p) !== hold.site) {
    chopping = undefined
    return
  }
  press({ key: 'click', choice: hold.site })
  hold.pending = false
  hold.next = s.now + tune.chopDelay
}
function drawSaw(left: boolean) {
  if (!room || !state || !live(state)) return false
  const saw = carriedSaw(state, room.sessionId)
  const work = saw && sawWork(state, saw)
  if (!saw || !work) return false
  press({ key: left ? 'sawLeft' : 'sawRight', id: saw.id, choice: work.site })
  return true
}
function stroke(source: Source = 'mouse') {
  if (!room || !state || !live(state) || hud.modal || openDialog()) return
  const p = state.players[room.sessionId]
  if (p.hand?.kind === 'wand') {
    if (!castingWith && canCast(p, state)) {
      castingWith = { source, item: p.hand.id, next: 0 }
      repeatCast(state, p)
    }
    return
  }
  if (p.hand?.kind === 'recorder') {
    if (!playingWith && p.hp && !p.slip && !p.pushing && performance.now() >= readyAt) {
      playingWith = { source, id: p.hand.id, carol: nextCarol() }
      art.recorder(playingWith.id, 1, playingWith.carol)
      send()
    }
    return
  }
  if (indoors(p)) return
  if (p.hand?.kind === 'bow') {
    if (!drawingWith) {
      drawingWith = source
      press({ key: 'draw' })
    }
    return
  }
  if (carriedSaw(state, p.id)) return
  if (state.drill && !p.hand) return press({ key: 'f' })
  if (isToolWeapon(p.hand?.kind)) {
    // Name the exact site. A missed attack stays a swing even if the
    // wolf has moved off a tree by the next room tick.
    if (startChopping(state, p, source)) return
    return press({ key: 'click' })
  }
  const id = p.hand?.kind === 'scissors' ? state.fold?.toy.id : state.mill.running?.id
  press(id === undefined ? { key: 'click' } : { key: 'click', id })
}

// Pointer lock changes asynchronously. An elf who captured the mouse keeps
// that preference through a menu, including switches between menu pages.
// An explicit Escape or a browser-initiated unlock cancels the preference.
let mouseLook: boolean | 'auto' = false,
  requesting = false,
  releasing = false,
  lockedAt = 0
const freeMouse = 'Mouse free · Drag to look or double-click to recapture'
function lockDenied() {
  if (!requesting) return
  requesting = false
  if (mouseLook && aiming()) {
    mouseLook = false
    toast(freeMouse)
  }
}
function syncMouse() {
  if (requesting || releasing) return
  const held = document.pointerLockElement === canvas
  const wanted = mouseLook && aiming()
  if (!wanted) {
    if (held) {
      releasing = true
      document.exitPointerLock()
    }
    return
  }
  if (held) return
  // The crew may have taken longer to ready up than the browser allows
  // after a click. In that case wait for a movement key in the game.
  if (
    mouseLook === 'auto' &&
    (navigator.userActivation?.isActive === false || document.hidden || !document.hasFocus())
  )
    return
  if (document.hidden || !document.hasFocus()) {
    mouseLook = false
    return
  }
  requesting = true
  try {
    // Older implementations signal success or denial only via events.
    canvas.requestPointerLock()?.catch(lockDenied)
  } catch {
    lockDenied()
  }
}
function releaseMouse() {
  mouseLook = false
  syncMouse()
}
function menuChanged() {
  // Called in the selection or dismissal gesture so the browser can grant
  // lock immediately. Clearing the drag also rules out a stray release.
  if (layout === 'Controller') mouseLook = false
  if (hud.modal || openDialog()) {
    const p = room && state?.players[room.sessionId]
    if (p?.melee || p?.swingAt) press({ key: 'unqueue' })
    clear()
  } else resetPad()
  syncMouse()
}
document.addEventListener('pointerlockerror', lockDenied)
document.addEventListener('pointerlockchange', (e) => {
  if (document.pointerLockElement !== canvas) {
    // An explicit release already stopped the old controls. A new movement
    // key can arrive before the browser delivers this notification.
    if (!releasing && mouseLook) {
      mouseLook = false
      clear()
    }
  } else {
    lockedAt = e.timeStamp
    if (mouseLook === 'auto') mouseLook = true
    if (el('#note').textContent === freeMouse) el('#note').hidden = true
  }
  requesting = releasing = drag = false
  syncMouse()
})
const bindings: Record<string, Action['key']> = {
  KeyE: 'e',
  KeyF: 'f',
  KeyX: 'x',
  Space: 'jump',
  KeyR: 'snatch',
  KeyB: 'unstrap',
  KeyQ: 'lift',
  KeyV: 'ride',
  KeyG: 'push',
}
// Pasting a different room's link in this tab can be a fragment-only
// navigation. Never keep playing in a room the address bar no longer names.
addEventListener('hashchange', () => location.reload())
const horseNaming = el<HTMLDialogElement>('#horse-naming')
const horseInput = el<HTMLInputElement>('#horse-name')
let namingSlot: HorseSlot | undefined
const suggestions = [
  '420BLAZEIT',
  'Dr. Neigh',
  'Capt. Clip Clop',
  'Prof. Hay',
  'Mr. Bit',
  'Capt. Clip Clop',
  "Ivy's Mount",
  'Paul Revere',
]
horseNaming.oncancel = (event) => event.preventDefault()
horseInput.form!.onsubmit = (event) => {
  event.preventDefault()
  const choice = horseInput.value.trim()
  if (choice && namingSlot) press({ key: 'nameHorse', horseSlot: namingSlot, choice })
  else horseInput.focus()
}

function updateHorseNaming(s: World, id: string) {
  const pending = live(s) ? unnamedHorse(s, id) : undefined
  if (horseNaming.open && pending !== namingSlot) horseNaming.close()
  if (!pending || openDialog() || hud.modal) return
  namingSlot = pending
  const names = suggestions.filter((name) => name !== s.horse?.name && name !== s.secondHorse?.name)
  horseInput.value = names[Math.floor(Math.random() * names.length)]
  horseInput.onfocus = () => {
    horseInput.value = ''
    horseInput.onfocus = null
  }
  horseNaming.showModal()
  menuChanged()
}

const editor = elfEditor((profile, stored) => {
  if (preview) preview.edit(profile)
  else room?.send('profile', profile)
  if (!stored) toast('Storage is blocked. Your elf is saved for this visit.')
})
function editElf() {
  if (!state || openDialog()) return
  const player = preview?.player ?? (room && state.players[room.sessionId])
  if (!player) return
  editor.show(player)
  menuChanged()
}
el('#roster').onclick = (event) => {
  if (
    event.target instanceof Element &&
    event.target.closest('#edit-elf') &&
    state?.phase === 'waiting'
  )
    editElf()
}
const tuner = difficultyTuner(
  (edit) => room?.send('tune', edit),
  (view) => room?.send('tuningView', view),
)
el('#modal').addEventListener('click', (event) => {
  if (!(event.target instanceof Element)) return
  if (event.target.closest('[data-restart]') && state && canRestart(state) && !openDialog()) {
    restart.showModal()
    menuChanged()
  }
  if (event.target.closest('[data-character]') && state && live(state)) editElf()
  if (event.target.closest('[data-tune]') && room && state && !openDialog()) {
    tuner.show(state, room.sessionId)
    menuChanged()
  }
})
const dialogs = [
  inviteDialog,
  solo,
  restart,
  about,
  horseNaming,
  editor.dialog,
  tuner.dialog,
  voice.dialog,
]
function openDialog() {
  return dialogs.find((dialog) => dialog.open)
}
for (const dialog of dialogs)
  dialog.addEventListener('close', () => {
    resetPad()
    syncMouse()
  })
el('#ready').onclick = () => {
  if (!interactive() || state?.phase !== 'waiting' || openDialog()) return
  if (preview) return
  if (online(state).length > 1) return press({ key: 'ready' })
  solo.showModal()
  menuChanged()
}
el('#solo-continue').onclick = () => {
  solo.close()
  press({ key: 'solo' })
}
el('#solo-invite').onclick = () => {
  solo.close()
  invite.click()
}
el('#restart-yes').onclick = () => {
  if (restart.open) press({ key: 'restart' })
}
el('#new-room').onclick = () => {
  if (!interactive() || !state || openDialog()) return
  if (
    state.phase !== 'waiting' &&
    !ended(state) &&
    !confirm('Leave this game and start a new room? Your crew can keep playing here.')
  )
    return
  location.assign('./index.html?new')
}
el('#info').onclick = () => {
  if (!interactive() || state?.phase !== 'waiting' || openDialog()) return
  closeKey(el('#about button'))
  about.showModal()
  menuChanged()
}
voice.button.onclick = () => {
  if (!connected || preview || openDialog()) return
  voice.open()
  menuChanged()
}
invite.onclick = () => {
  if (!interactive() || openDialog()) return
  if (room && location.hash !== '#' + room.roomId) return
  const id = room?.roomId || targetRoom
  if (!id) return toast('Your invite will be ready when the room opens')
  clear()
  const full =
    preview?.check?.mode === 'full' ||
    (!!state && Object.keys(state.players).length >= spawn.length)
  void copyInvite(id, full, toast).then(() => {
    if (inviteDialog.open) {
      closeKey(el('#invite-dialog button'))
      menuChanged()
    }
  })
}
addEventListener('keydown', (e) => {
  if (!interruption.hidden || e.ctrlKey || e.altKey || e.metaKey || !interactive()) return
  if (
    e.target instanceof Element &&
    e.target.closest('#graphics-warning, #low-graphics') &&
    /^(Space|Enter)$/.test(e.code)
  )
    return
  const dialog = openDialog()
  if (dialog === horseNaming || dialog === editor.dialog || dialog === tuner.dialog) return
  if ((!dialog || dialog === voice.dialog) && (e.code === 'KeyY' || e.code === 'KeyT')) {
    e.preventDefault()
    if (e.repeat) return
    if (e.code === 'KeyT') voice.talk()
    else if (dialog) dialog.close()
    else voice.button.click()
    return
  }
  // The screen behind Controls may still be visible until the next frame.
  // Start keyboard navigation at the selector, even during that transition.
  if (!dialog && e.code === 'Tab' && hud.modal) {
    const selector = document.querySelector('#modal select')
    if (selector instanceof HTMLSelectElement) {
      if (!el('#modal').contains(document.activeElement)) {
        e.preventDefault()
        selector.focus()
      }
      return
    }
  }
  // Leave arrow navigation and native type-ahead to the control selector.
  if (
    e.target instanceof HTMLSelectElement &&
    /^(Arrow|Home|End|Enter|Space|Key[WNC])/.test(e.code)
  )
    return
  const code = inputCode(e.code, hud.modal ? undefined : state?.drill)
  // Num Lock off can otherwise scroll the page, move focus or delete text.
  if (layout === 'Numpad' && code !== e.code && code && (!dialog || code === 'KeyX'))
    e.preventDefault()
  // A new direction held through the blackout takes effect as the room
  // appears. control() keeps the elf still until then.
  if (e.repeat || (performance.now() < readyAt && !/^Key[WASD]$/.test(code))) return
  if (dialog) {
    if (dialog === solo && code === 'KeyI') {
      e.preventDefault()
      el('#solo-invite').click()
      return
    }
    // Consume the close key only in the topmost dialog. Native cancellation and
    // clipboard shortcuts remain available for the selected invite link.
    if (code === 'KeyX') {
      e.preventDefault()
      dialog.close()
      syncMouse()
    }
    return
  }
  if (code === 'KeyI') {
    e.preventDefault()
    invite.click()
    return
  }
  if (code === 'Escape' && !hud.modal && mouseLook) {
    clear()
    releaseMouse()
    return
  }
  if (mouseLook === 'auto' && !drag && /^Key[WASD]$/.test(code)) syncMouse()
  if (state?.drill && !hud.modal) {
    if (state.trial && state.drill !== 'live' && (code === 'ArrowLeft' || code === 'ArrowRight')) {
      e.preventDefault()
      const i = trials.indexOf(state.trial.kind)
      const foe = trials[(i + trials.length + (code === 'ArrowRight' ? 1 : -1)) % trials.length]
      room?.send('practice', { round, foe })
      return
    }
    const kit = code.startsWith('Digit') ? Number(code.slice(-1)) - 1 : -1
    if (code === 'Enter' || code === 'KeyR' || (practiceKits[kit] && state.drill !== 'live')) {
      e.preventDefault()
      room?.send('practice', {
        round,
        start: code === 'Enter',
        reset: code === 'KeyR',
        kit,
      })
      return
    }
    if (
      !['KeyH', 'KeyK', 'KeyL', 'KeyN', 'KeyP'].includes(code) &&
      (state.drill !== 'live' || /^(Key[JM]|Tab|Digit)/.test(code))
    )
      return
  }
  if (actionDown(code, 'key')) e.preventDefault()
})
function actionDown(code: string, source: 'key' | 'pad') {
  if (hud.key(code, state)) return true
  if (hud.modal || !state || keys.has(code)) return false
  if (state.phase === 'waiting') {
    const angel = code === 'KeyE' && !prediction.local.hp
    if ((!angel && !/^(Key[WASDFC]|Space)$/.test(code)) || !playInSnow()) return false
  } else if (!live(state)) return false
  if (code === 'KeyZ') return startFreeLook(source)
  if (code.startsWith('Shift') && combatNear(state, prediction.local)) {
    send()
    press({ key: 'dodge' })
    return true
  }
  if (code === 'KeyC') {
    // Drag-only play and browsers without pointer lock can still fire or help.
    if (state.phase === 'waiting') press({ key: 'f' })
    else stroke(source)
    return true
  }
  if (source === 'key' && (code === 'KeyA' || code === 'KeyD')) {
    // Keep steering on approach. A fresh side tap at rest only moves the blade.
    if (
      sawKeys.size ||
      (!down('W') && !down('S') && !down('A') && !down('D') && drawSaw(code === 'KeyA'))
    ) {
      sawKeys.add(code)
      return true
    }
  }
  if (!/^Key[WASD]$/.test(code) && !bindings[code] && !/^Digit[1-3]$/.test(code)) return false
  if (source === 'key') keys.add(code)
  else if (code === 'KeyE') padUse = true
  if (code === 'KeyW' || code === 'KeyS') coast = false
  if (bindings[code]) press({ key: bindings[code] })
  else if (code.startsWith('Digit')) press({ key: 'equip', qty: Number(code.slice(-1)) })
  else send()
  return true
}
addEventListener('keyup', (e) => {
  if (e.code === 'KeyT') voice.release()
  const code = inputCode(e.code, hud.modal ? undefined : state?.drill)
  if (code === 'KeyZ') stopFreeLook('key')
  sawKeys.delete(code)
  if (code === 'KeyC' && drawingWith === 'key') loose()
  if (code === 'KeyC') {
    stopCasting('key')
    stopRecorder('key')
    stopChopping('key')
  }
  if (keys.delete(code) && /^Key[WASDE]$/.test(code)) {
    if (code === 'KeyW')
      coast = !down('S') && !!state && canCoast(state, prediction.local)
    send()
  }
})
addEventListener('blur', clear)
document.addEventListener('visibilitychange', () => {
  rate.reset()
  if (document.hidden) clear()
})

function aiming() {
  // Leave the lobby canvas inert so clicking to focus can't start a swing
  // or carry a drag through the last Ready vote.
  return (
    interruption.hidden &&
    interactive() &&
    state &&
    (!state.drill || state.drill === 'live') &&
    live(state) &&
    !hud.modal &&
    !openDialog()
  )
}
el('#belt').onclick = (event) => {
  if (event.target instanceof Element && event.target.closest('[data-unstrap]') && aiming())
    press({ key: 'unstrap' })
}
canvas.oncontextmenu = (e) => {
  if (aiming()) e.preventDefault()
}
canvas.ondblclick = (e) => {
  if (e.button || e.ctrlKey || e.altKey || e.metaKey || !state || !live(state) || !aiming()) return
  e.preventDefault()
  mouseLook = true
  syncMouse()
}
// Pointer events report only the first pressed button. A right click
// while the left button draws the bow still emits a mouse event.
canvas.onmousedown = (e) => {
  if (e.button === 2 && drawingWith) {
    e.preventDefault()
    lower()
  }
}
canvas.onpointerdown = (e) => {
  // A second click can arrive after the browser has started locking
  // the pointer but before pointerlockchange updates the document.
  if (requesting || releasing) return
  if (e.button === 2 && drawingWith) return
  if (e.button === 2 && startFreeLook('mouse')) {
    e.preventDefault()
    if (!document.pointerLockElement) {
      dragX = e.clientX
      dragY = e.clientY
      canvas.setPointerCapture(e.pointerId)
    }
    return
  }
  if (e.button === 2 && aiming() && state && combatNear(state, prediction.local)) {
    e.preventDefault()
    press({ key: 'guard' })
    return
  }
  if (!e.isPrimary || e.button !== 0 || e.ctrlKey || e.altKey || e.metaKey || !aiming()) return
  if (document.pointerLockElement === canvas) {
    stroke()
  } else {
    const held = room && state?.players[room.sessionId]?.hand?.kind
    if (holdingBow() || held === 'recorder' || held === 'wand') stroke()
    drag = true
    dragStarted = e.timeStamp
    dragX = e.clientX
    dragY = e.clientY
    moved = 0
    const p = room && state?.players[room.sessionId]
    if (state && live(state) && p && isToolWeapon(p.hand?.kind))
      startChopping(state, p, 'mouse', true)
    canvas.setPointerCapture(e.pointerId)
  }
}
canvas.onpointermove = (e) => {
  if (
    !aiming() ||
    (!drag && lookingWith?.source !== 'mouse' && document.pointerLockElement !== canvas)
  )
    return
  // Pointer lock can deliver a queued move from before the click.
  if (e.timeStamp < dragStarted) return
  // Absolute pointer coordinates stay on the canvas through a captured
  // drag, even when a window switch resets the OS relative-mouse origin.
  const locked = document.pointerLockElement === canvas
  // Some browsers deliver a queued cursor warp after locking. It was
  // generated before capture and must not turn the elf on the first frame.
  if (locked && (requesting || e.timeStamp <= lockedAt)) return
  const dx = locked ? e.movementX : e.clientX - dragX
  const dy = locked ? e.movementY : e.clientY - dragY
  dragX = e.clientX
  dragY = e.clientY
  moved += Math.abs(dx) + Math.abs(dy)
  if (!locked && moved >= 4 && mouseLook === 'auto') mouseLook = false
  look(dx * 0.004, dy * 0.003)
}
function look(yaw: number, pitch: number) {
  if (indoors(prediction.local)) return
  if (lookingWith) return follow.orbit(yaw, pitch)
  follow.yaw = diff(follow.yaw + yaw, 0)
  const bow = holdingBow()
  const level = defaultPitch + neutralAngle
  follow.pitch = clamp(
    follow.pitch + pitch,
    bow ? level - maxAngle : -0.38,
    bow ? level - minAngle : 0.94,
  )
}
canvas.onpointerup = (e) => {
  if (e.button === 2) stopFreeLook('mouse')
  if (!e.isPrimary || e.button !== 0) return
  if (drawingWith === 'mouse' || playingWith?.source === 'mouse' || castingWith?.source === 'mouse') {
    if (drawingWith === 'mouse') loose()
    stopCasting('mouse')
    stopRecorder('mouse')
    if (drag && aiming()) {
      mouseLook = true
      syncMouse()
    }
    drag = false
    return
  }
  const swung = chopping?.source === 'mouse' && !chopping.pending
  const tap = !holdingBow() && drag && moved < 4 && !e.ctrlKey && !e.altKey && !e.metaKey
  drag = false
  if (tap && !document.pointerLockElement && aiming() && room && state) {
    // A short first click uses a held tool or weapon in the view direction,
    // just like C. It works even in a browser that refuses pointer lock.
    if (
      !swung &&
      e.timeStamp - dragStarted < 500 &&
      (state.drill || isHandheldGear(state.players[room.sessionId].hand))
    )
      stroke()
    mouseLook = true
    syncMouse()
  }
  stopChopping('mouse')
}
canvas.onpointercancel = clear
// Releasing left while another button stays down emits no pointerup.
addEventListener('mouseup', (e) => {
  if (e.button === 2) stopFreeLook('mouse')
  if (e.button === 0) {
    stopCasting('mouse')
    stopRecorder('mouse')
    stopChopping('mouse')
  }
})

function pollController(s: World, dt: number, time: number) {
  const pad = controller.poll(time)
  if (padConnected && (!pad || pad.changed)) {
    resetPad()
    coast = false
    if (drawingWith === 'pad') lower()
    stopFreeLook('pad')
    stopChopping('pad')
    stopCasting('pad')
    stopRecorder('pad')
    send()
    if (!pad) toast('Controller disconnected · Press the H key for controls')
  }
  padConnected = !!pad
  if (!pad || time < readyAt) return
  if (pad.released.includes('X') && padUse) {
    padUse = false
    send()
  }
  const dialog = openDialog()
  if (dialog) {
    if (dialog !== horseNaming && pad.pressed.includes('B')) dialog.close()
    else padMenu.update(dialog, pad, time)
    return
  }
  if (pad.pressed.includes('Menu') && hud.key('KeyH', s)) return
  if (pad.pressed.includes('View')) {
    if (s.drill && !hud.modal && s.drill === 'live') room?.send('practice', { round, reset: true })
    else if (!s.drill) hud.key('KeyM', s)
    return
  }
  if (hud.modal) {
    if (pad.pressed.includes('B')) hud.key('KeyX', s)
    else padMenu.update(el('#modal .panel'), pad, time)
    return
  }
  if (s.drill && s.drill !== 'live') {
    padMenu.update(el('#practice .duel-menu'), pad, time)
    return
  }
  if (s.phase === 'waiting' && !el('#lobby').hidden) {
    // The left stick moves the elf while the D-pad can reach the lobby
    // buttons. Return A to jumping as soon as the player moves.
    const moving = pad.move.x || pad.move.y
    const slap = pad.pressed.includes('RB') || pad.pressed.includes('RT')
    const angel = !prediction.local.hp && pad.pressed.includes('X')
    const main = el('main')
    if ((moving || slap || angel) && playInSnow()) padMenu.clear()
    if (prediction.local.roaming) {
      padMove = pad.move
      if (angel) {
        padUse = true
        press({ key: 'e' })
      }
      if (slap) press({ key: 'f' })
      if (pad.pressed.includes('Y')) el('#ready').click()
      if (!padMenu.active(main) && !pad.pressed.some((b) => ['←', '↑', '↓', '→'].includes(b))) {
        if (pad.pressed.includes('A')) press({ key: 'jump' })
        return
      }
    }
    padMenu.update(main, pad, time)
    return
  }
  if (!live(s)) {
    if (s.phase === 'snowflake') padMenu.update(el('#snowflake'), pad, time)
    else if (ended(s)) padMenu.update(el('#outcome'), pad, time)
    return
  }
  playWithPad(s, pad, dt)
}

function playWithPad(s: World, pad: PadFrame, dt: number) {
  if (pad.released.includes('LT')) stopFreeLook('pad')
  if (pad.pressed.includes('LT') && !drawingWith) startFreeLook('pad')
  if (pad.move.y || down('W') || down('S')) coast = false
  else if (padMove.y < 0) coast = canCoast(s, prediction.local)
  padMove = pad.move
  if (pad.look.x || pad.look.y) look(pad.look.x * 3.6 * dt, pad.look.y * 2.2 * dt)
  for (const button of pad.pressed) {
    if (
      (button === '←' || button === '→') &&
      !pad.held.has(button === '←' ? '→' : '←') &&
      drawSaw(button === '←')
    )
      continue
    const code = (pad.held.has('↓') && withDown[button]) || padBindings[button]
    if (!code || (s.drill && /^(Key[JM]|Tab|Digit)/.test(code))) continue
    if (code === 'KeyI') {
      invite.click()
      return
    }
    if (code === 'Guard') {
      if (drawingWith) lower()
      else if (!lookingWith && combatNear(s, prediction.local)) press({ key: 'guard' })
    } else actionDown(code, 'pad')
    // A station may have opened. Never apply another edge to the new screen.
    if (hud.modal) return
  }
  if (pad.released.includes('RT') && drawingWith === 'pad') loose()
  if (pad.released.includes('RT')) {
    stopCasting('pad')
    stopRecorder('pad')
    stopChopping('pad')
  }
}

function snapshot(s: World) {
  voice.snapshot(s)
  const me = preview?.player ?? s.players[room!.sessionId]
  if (!me?.connected) return
  received = performance.now()
  if (!preview) check?.packet(received, s.now)
  const prev = state
  if (s.phase !== prev?.phase) rate.reset()
  if (coast && !canCoast(s, me, true)) coast = false
  state = s
  tuner.update(s)
  if (lookingWith && (!live(s) || s.round !== round || freeLookTarget(me) !== lookingWith.target))
    stopFreeLook()
  if (
    playingWith &&
    (s.round !== round || !me.hp || me.slip || me.pushing || me.hand?.id !== playingWith.id)
  )
    stopRecorder()
  if (about.open && s.phase !== 'waiting') about.close()
  if (restart.open && s.round !== round) restart.close()
  if (solo.open && (s.phase !== 'waiting' || online(s).length > 1)) solo.close()
  const newMap = prev?.mapSeed !== s.mapSeed
  if (s.round !== round || newMap) {
    if (s.phase === 'tally' && s.bedtime && prev?.phase === 'working') crossThreshold(true)
    const joiningLobby = !newMap && prev?.phase === 'waiting' && s.phase === 'waiting'
    if (editor.dialog.open && !joiningLobby) editor.dialog.close()
    chopping = castingWith = undefined
    const startingShift =
      !newMap && prev?.phase === 'waiting' && !!prev.players[me.id] && s.phase === 'working'
    const keepPlaying = startingShift && prediction.local.roaming
    drawingWith = undefined
    round = s.round
    if (!keepPlaying) {
      keys.clear()
      resetPad()
      coast = false
    } else padMenu.clear()
    if (!joiningLobby) {
      drag = false
      if (s.phase === 'waiting') releaseMouse()
      follow.reset(keepPlaying ? prediction.local : me, startingShift)
      follow.resize(innerWidth, innerHeight)
    }
    anticipation = new Anticipation()
    // A new round resets inputs and poses. The snow lasts until dawn.
    prediction = new Prediction(me, newMap ? undefined : prediction?.paths)
    lifts = new Lifts()
    art?.reset(
      !prev || (s.phase === 'working' && !startingShift) || (s.phase === 'waiting' && !joiningLobby),
    )
    // Leave Controls open when the local lobby becomes the shared lobby.
    if (!joiningLobby) hud.reset(received)
  }
  // A fresh shift, a late join or a practice retry can start on a vote
  // from another tab. Only a focused keyboard player should get capture.
  if (live(s) && (!prev || !live(prev) || s.round !== prev.round)) {
    if (layout !== 'Controller' && (!prev || prev.phase === 'waiting' || s.drill || mouseLook))
      mouseLook = 'auto'
    syncMouse()
  } else if (prev && live(prev) && !live(s)) syncMouse()
  if (live(s) && indoors(prediction.local) !== indoors(me)) {
    // Begin decoding on the confirmed crossing. The previous camera
    // stays on screen for the first half of the existing door fade.
    if (indoors(me)) art.models.request('cabin')
    crossThreshold()
    follow.reset(me)
    follow.resize(innerWidth, innerHeight)
    lifts = new Lifts()
    drawingWith = undefined
    keys.clear()
    resetPad()
    coast = false
  }
  // Opposite handles are usually approached from opposite directions. Give
  // the crew a common "forward" just once, then leave everyone's look free.
  const c = carried(s, me.id)
  const mount = me.horse && riderSlot(s, me.id)
  if (mount && s[mount]) {
    if (!prev?.players[me.id]?.horse || riderSlot(prev, me.id) !== mount)
      turnToLoad = diff(s[mount].motion.yaw, follow.yaw)
  } else if (c && c.liftedAt !== null) {
    if (carried(prev, me.id)?.liftedAt !== c.liftedAt) turnToLoad = diff(c.motion.yaw, follow.yaw)
  } else turnToLoad = 0
  prediction.reconcile(me, s)
  repeatChop(s, me)
  repeatCast(s, me)
}

function frame(time: number) {
  const s = state
  if (!s || !interactive() || !interruption.hidden) return
  const before = check ? performance.now() : 0
  const dt = clamp((time - last) * 0.001, 0, 0.075)
  last = time
  const now = s.now + clamp(time - received, 0, preview ? Infinity : 500)
  if (turnToLoad) {
    const step =
      reducedMotion.matches || Math.abs(turnToLoad) < 0.002
        ? turnToLoad
        : turnToLoad * (1 - Math.exp(-dt * 11))
    follow.yaw = diff(follow.yaw + step, 0)
    turnToLoad -= step
  }
  if (layout === 'Controller' && !document.hidden && document.hasFocus()) {
    pollController(s, dt, time)
  }
  if (preview && (!yardReady || preview.check?.provisionalMap)) {
    editor.draw(time, dt)
    hud.update(s, preview.player, [], now, time, preview)
    return
  }
  // Sample mouse steering once per display frame while turning. The
  // local worker still applies only the newest input on each physics tick.
  const steering =
    (coast || prediction.local.sled || prediction.local.horse === 'front') && follow.yaw !== sentYaw
  if (inControl(s) && (steering || time - sent >= 1000 / tune.hz - 1)) send()
  if (time < fadeUntil) return
  // Keep the /check/ resolution passes fixed. During a shift High has no
  // frame monitor and only the explicit controls can switch quality.
  if ((graphics.low ? !check : watchWelcome && s.phase === 'waiting') && !document.hidden) {
    const action = rate.frame(time, graphics.low)
    if (action === 'low') warn('slow')
    if (action === 'resize') {
      const ratio = rate.lowPixelRatio(innerWidth, innerHeight)
      if (ratio !== renderer.getPixelRatio()) renderer.setPixelRatio(ratio)
    }
  }
  const people = lifts.update(prediction.advance(control(), dt), dt, now)
  const local = (people[0] = anticipation.show(people[0], now))
  if (local.hand?.kind === 'bow') local.angle = bowAngle()
  const view = prediction.drivingView(s)
  if (!ended(s))
    follow.update(
      local,
      dt,
      people,
      s.phase === 'siege' ? s.enemies.find((e) => e.kind === 'santa') : undefined,
      view,
      reducedMotion.matches,
    )
  // Sample the view before the visual shake from a fall or impact.
  listenerView(ears, local, camera.matrixWorld)
  if (!reducedMotion.matches && live(s)) {
    if (local.knock?.cause === 'fall' && now - local.knock.at < 530) {
      const age = Math.max(0, now - local.knock.at)
      const kick = (1 - age / 530) ** 2
      camera.position.y += 0.17 * Math.sin(age * 0.065) * kick
      camera.rotateX(0.057 * Math.sin(age * 0.038 + 0.74) * kick)
      camera.rotateZ(0.036 * Math.sin(age * 0.061) * kick)
      camera.updateMatrixWorld()
    }
    const shot = s.cannon?.shot
    if (shot && now >= shot.at && now - shot.at < 445) {
      const age = now - shot.at
      const kick = (1 - age / 445) ** 2 * clamp((29 - dist(local, shot.from)) / 21, 0, 1)
      camera.position.y += 0.142 * Math.sin(age * 0.062) * kick
      camera.rotateX(0.046 * Math.sin(age * 0.043 + 0.42) * kick)
      camera.rotateZ(0.021 * Math.sin(age * 0.072) * kick)
      camera.updateMatrixWorld()
    }
    const shock = timberShock(s, local, now)
    if (shock) {
      camera.position.y += 0.086 * shock
      camera.rotateX(0.017 * shock)
      camera.rotateZ(0.006 * shock)
      camera.updateMatrixWorld()
    }
  }
  if (local.melee?.hit && !reducedMotion.matches) {
    const elapsed = now - local.melee.hit
    if (elapsed >= 0 && elapsed < 135) {
      const pulse = Math.sin(elapsed * 0.055) * (1 - elapsed / 135)
      camera.rotateX(0.009 * pulse)
      camera.updateMatrixWorld()
    }
  }
  voice.update(people, s, ears, time)
  hud.update(s, local, people.slice(1), now, time, preview, waitingForView)
  updateHorseNaming(s, local.id)
  if (s.drill) drill(s, local, now)
  // The preview is a camera reference only. Reveal the actual seat first.
  const active = art.update(view, people, now, dt, camera, ears, hud.guide, !!preview, prediction.paths)
  if (active) art.render(active, camera)
  if (waitingForView !== (active === undefined)) {
    waitingForView = active === undefined
    canvas.classList.toggle('loading-view', waitingForView)
  }
  if (editor.dialog.open && s.phase !== 'waiting' && !hud.modal) editor.dialog.close()
  editor.draw(time, dt)
  // Reveal the yard behind the controls after its first complete frame.
  if (canvas.hidden) {
    canvas.hidden = false
    progress.value = progress.max
    el('#loading').hidden = true
    // Give the first room snapshot, controls and lobby audio a head start.
    // Fetch later views one at a time, at low priority, after first paint.
    setTimeout(() => {
      // An invite may have revealed a Practice room after the preview.
      if (!state?.drill) void art.models.prefetchViews()
    }, 3000)
    if (preview) canvas.animate([{ opacity: 0 }, { opacity: 1 }], 160)
  }
  if (!preview && !whiteout.hidden) whiteout.hidden = true
  check?.frame(time, performance.now() - before)
}
function fail(title: string, hint: string, button?: string) {
  whiteout.hidden = true
  art?.silence()
  if (preview) {
    preview = state = undefined
    el('#lobby').removeAttribute('aria-busy')
    hud.reset(performance.now())
  }
  connected = false
  clear()
  releaseMouse()
  openDialog()?.close()
  el('#loading').hidden = true
  el('#room').hidden = true
  el('#error').hidden = false
  el('#error p').textContent = title
  el('#error small').textContent = hint
  retry.hidden = !button
  retry.disabled = false
  retry.textContent = button ?? ''
}
// Retrying must not follow a change to localStorage from a different tab.
const targetRoom = destination()
function showLobby() {
  if (new URLSearchParams(location.search).has('practice')) return
  whiteout.hidden = false
  el('#loading').hidden = yardReady
  preview = new LobbyPreview()
  el('#lobby').setAttribute('aria-busy', 'true')
  el('#error').hidden = true
  invite.hidden = !targetRoom
  snapshot(preview.world)
  renderer.setAnimationLoop(frame)
}
async function connect(session: Session) {
  session.on('waiting', (check) => preview?.update(check))
  try {
    const joined = await enterRoom(targetRoom, session)
    await session.prepared
    room = joined
  } catch (e) {
    session.terminate()
    await session.prepared
    const { title, hint, retry, problem } = inviteError(e)
    analytics?.error(problem)
    return fail(title, hint, retry)
  }
  rememberRoom(room)
  announceRoom(room.roomId)
  if (canvas.hidden) progress.value = 97
  connected = true
  saveSeat(room)
  voice.attach(room)
  room.on('blocked', toast)
  let local = preview
  function present(s: World) {
    if (local) {
      preview = undefined
      el('#lobby').removeAttribute('aria-busy')
    }
    snapshot(s)
    // A profile can change after the worker has sent its join request.
    if (local?.edited) session.send('profile', local.edited)
    // Never apply speculative commands to an existing crew, including a
    // different visitor who won the election while we were loading.
    if (local && session.openedLobby && s.phase === 'waiting') {
      if (local.choice) press({ key: 'difficulty', choice: local.choice })
      if (local.days) press({ key: 'campaign', qty: local.days })
    }
    local = undefined
  }
  // Leave the worker, room and seat running during a map switch. Only the
  // latest snapshot matters. Never mutate the shared terrain bindings while
  // an earlier scene is still sampling them asynchronously.
  let pending: World | undefined
  async function rebuild() {
    yardReady = false
    const lobby = el('#lobby')
    // An expired campaign can reopen with a new seed during admission.
    // Keep its preview and Connecting button in place until the first frame.
    if (!preview) {
      clear()
      releaseMouse()
      openDialog()?.close()
      if (lobby.hidden) hud.reset(performance.now())
      else lobby.setAttribute('aria-busy', 'true')
      lobby.inert = true
      el('#loading label').textContent = 'Preparing the valley…'
      el('#loading').hidden = false
    }
    whiteout.hidden = false
    canvas.hidden = true
    try {
      progress.value = 10
      await paintLoading()
      while (pending && pending.mapSeed !== valley.seed) {
        const release = art.retire()
        try {
          selectValley(pending.mapSeed)
          if (preview) preview.world.mapSeed = valley.seed
          await prepareYard(art.models.forValley())
        } finally {
          release()
        }
      }
    } finally {
      lobby.inert = false
      lobby.removeAttribute('aria-busy')
    }
    const latest = pending
    pending = undefined
    yardReady = true
    rate.reset()
    if (latest && connected) present(latest)
  }
  room.on('snap', (s) => {
    if (connected && s.players[session.sessionId]?.connected) analytics?.observe(s)
    if (pending) pending = s
    else if (s.mapSeed === valley.seed) present(s)
    else {
      pending = s
      void rebuild().catch((error) => {
        console.error(error)
        session.terminate()
        fail('Unable to load this valley', 'Reload to rejoin your crew.', 'Reload')
      })
    }
  })
  room.on('drop', () => {
    analytics?.error('disconnect')
    voice.pause()
    state = undefined
    prediction?.suspend()
    fail(
      'Disconnected · Reconnecting to your crew…',
      `Your seat is held for ${reservationSeconds} seconds. Anything you carried drops nearby.`,
    )
  })
  room.on('reconnect', () => {
    connected = true
    voice.resume()
    queueMicrotask(() => saveSeat(room!))
    el('#room').hidden = false
    el('#error').hidden = true
    toast('Reconnected · Back in the workshop')
  })
  room.on('leave', () => {
    analytics?.error('session')
    voice.leave()
    fail(
      'Disconnected',
      'Rejoin this room to return to your crew if a seat is still available.',
      'Rejoin room',
    )
  })
  el('#error').hidden = true
  invite.hidden = false
  if (!preview) renderer.setAnimationLoop(frame)
}
async function boot() {
  if (targetRoom && !/^[a-zA-Z0-9_-]{1,64}$/.test(targetRoom)) {
    analytics?.error('invite')
    return fail('This invite is invalid', 'Ask your friend to send the full invite link.')
  }
  const params = new URLSearchParams(location.search)
  if (!targetRoom) {
    const selected = params.has('new') && history.state?.atlasSeed
    selectValley(isMapSeed(selected) ? selected : randomMapSeed())
  }
  try {
    renderer = gameRenderer(canvas)
  } catch (error) {
    analytics?.error('webgl')
    whiteout.hidden = true
    console.error(error)
    el('main').hidden = true
    document.body.append(graphicsWarning('unavailable'))
    return
  }
  // Keep consuming worker snapshots while the GPU is unavailable.
  // Release held controls immediately so a walker can't run off blind.
  canvas.addEventListener('webglcontextlost', (event) => {
    analytics?.error('context')
    event.preventDefault()
    voice.leave()
    clear()
    releaseMouse()
    openDialog()?.close()
    el('main').inert = true
    art?.silence()
    interruption.hidden = false
  })
  el('#interrupted button').onclick = () => location.reload()
  // Three restores its context first. Our footprints are a separate GPU
  // target, so clear and bind it again before sampling the snow shader.
  canvas.addEventListener('webglcontextrestored', async () => {
    resize()
    await art?.prepare(camera)
    last = performance.now()
    el('main').inert = false
    interruption.hidden = true
    if (connected) toast('Workshop restored')
  })
  const gpu = rendererName(renderer.getContext())
  const software = isSoftwareRenderer(gpu)
  let low = software
  try {
    low ||= localStorage.getItem(lowPreference) === 'yes'
  } catch {
    // Renderer detection also works without storage.
  }
  if (low) selectGraphics(true)
  else resize()
  window.addEventListener('resize', resize)
  if (import.meta.env.MODE === 'check') check = frameCheck(renderer, gpu, graphics)
  if (software) warn('software')
  else if (!graphics.low) watchWelcome = true
  // Reading shader logs on first use forces a GPU round trip, even after warm-up.
  // Keep diagnostics in development and the graphics-check build.
  if (import.meta.env.MODE === 'production') renderer.debug.checkShaderErrors = false
  progress.value = 5
  follow.reset(spawn[0])
  follow.update(spawn[0], 0)
  const models = loadModels((fraction) => {
    const value = 5 + Math.round(56 * fraction)
    if (value > progress.value) progress.value = value
  }).then((loaded) => {
    // The opening ribbon can transfer during graphics setup, after the
    // models and terrain textures have finished using the connection.
    document.head.append(el<HTMLTemplateElement>('#shift-art').content)
    editor.load(loaded)
    return loaded
  })
  // Download assets during the room lookup. Models capture the light
  // fields and snow grid at creation, so build once we have a seed.
  async function prepare(seed: number) {
    const loaded = await models
    const changed = seed !== valley.seed
    if (changed) selectValley(seed)
    if (preview) preview.world.mapSeed = seed
    await prepareYard(changed ? loaded.forValley() : loaded)
    yardReady = true
    if (preview?.check?.provisionalMap) el('#loading').hidden = true
  }
  async function join() {
    showLobby()
    const session = new Session(targetRoom && !yardReady ? prepare : undefined)
    try {
      // A fresh host waits for the yard before creating the room document.
      if (!targetRoom && !yardReady) await prepare(valley.seed)
      await Promise.all([models, connect(session)])
    } catch (error) {
      session.terminate()
      throw error
    }
  }
  retry.onclick = () => {
    if (room) return location.reload()
    // Reuse downloads even if the worker failed before the seed arrived.
    retry.disabled = true
    retry.textContent = 'Connecting…'
    void join().catch(bootError)
  }
  await join()
}
async function prepareYard(models: Awaited<ReturnType<typeof loadModels>>) {
  const scene = new T.Scene()
  art = await build(
    scene,
    renderer,
    camera,
    models,
    (fraction) => {
      progress.value = 61 + Math.round(14 * fraction)
    },
    undefined,
    graphics.low,
  )
  // The warning is interactive while the models load.
  await applyGraphics()
  progress.value = 84
  // Yield between the portrait, environment, trail and yard passes.
  // Never depend on animation frames while a tab is in the background.
  await art.prepare(camera, async (fraction) => {
    progress.value = 84 + Math.round(8 * fraction)
    if (!document.hidden) await new Promise<void>((resolve) => setTimeout(resolve, 0))
  })
  progress.value = 92
  // Practice skips the lobby. Its first wolf and yard buffers can
  // otherwise wait synchronously behind the same queue on the first input.
  await finishWarmup(renderer)
  // The player can change the setting during any of the warm-up yields.
  if (graphics.low !== art.models.low) await applyGraphics()
  if (preview) art.reset(true)
}
function bootError(error: unknown) {
  retry.onclick = () => location.reload()
  analytics?.error('boot')
  console.error(error)
  fail('Unable to open the yard', 'Reload this tab to try again.', 'Reload')
}
boot().catch(bootError)
