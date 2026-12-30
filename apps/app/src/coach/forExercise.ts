import type { MoveId } from '@/coach3d/moves'
import { EX, type Exercise } from '@/lib/ex'
import { slotOf } from '@/lib/plan'

const FREE = /dumbbell|kettlebell|weighted|band/

/**
 * Which of the coach's movements shows an exercise. The catalogue has 1,324 exercises and the
 * coach has about forty movements, so this is the pattern (a row, a hinge, a press), with the
 * equipment where it changes what you see. `exact` says whether the pattern is a fair picture of
 * the exercise itself; when it is not, screens lead with the exercise's own animation.
 */
export function moveFor(id: string): { move: MoveId; exact: boolean } {
  const ex: Exercise | undefined = EX[id]
  if (!ex) return { move: 'ready', exact: false }
  const n = ex.n.toLowerCase()
  const eq = ex.eq.toLowerCase()
  const bar = /barbell|smith|trap bar/.test(eq)
  const cable = /cable|band/.test(eq)
  const machine = /machine|assisted/.test(eq)
  const body = /body weight/.test(eq)
  const free = FREE.test(eq)
  const as = (move: MoveId, exact = true) => ({ move, exact })

  if (/plank/.test(n) && !/side/.test(n)) return as('plank')
  if (/farmer|carry/.test(n)) return as('carry')
  if (/shrug/.test(n)) return as('shrug', !machine)
  if (/\bwalk/.test(n) && ex.bp === 'cardio') return as('walk')

  switch (slotOf(id)) {
    case 'squat':
      if (bar && !/front|overhead|zercher|hack|sumo/.test(n)) return as('squat')
      if (/goblet/.test(n) || (free && !/overhead/.test(n))) return as('goblet', /goblet/.test(n))
      return body ? as('airSquat', !/jump|sumo/.test(n)) : as('squat', false)
    case 'hinge':
      if (/romanian|stiff|straight leg|good morning/.test(n))
        return as('rdl', bar && !/morning/.test(n))
      if (/deadlift/.test(n)) return as('deadlift', bar && !/sumo/.test(n))
      return as('rdl', false)
    case 'lunge':
      return as('lunge', /lunge|split squat/.test(n) && !bar)
    case 'leg-press':
      return as('legPress', /leg press/.test(n))
    case 'quad-iso':
      return as('legExt', /extension/.test(n))
    case 'ham-curl':
      return as('hamCurl', /curl/.test(n) && machine)
    case 'glute':
      return as('hipThrust', /thrust|bridge/.test(n))
    case 'calf':
      return as('calf', !/seated|donkey|press/.test(n))
    case 'h-push':
      if (/push-?\s?up/.test(n)) return as('pushup', !/kneeling|wall|clap|one arm/.test(n))
      if (/dumbbell|kettlebell/.test(eq))
        return as('dbBench', !/one arm|decline|floor|squeeze/.test(n))
      return as('bench', bar && !/decline|close|reverse|floor/.test(n))
    case 'incline-push':
      return /push-?\s?up/.test(n) ? as('pushup', false) : as('incline', !machine && !cable)
    case 'v-push':
      return bar
        ? as('press', !/seated|behind/.test(n))
        : as('dbPress', free && !/arnold|one arm/.test(n))
    case 'dip':
      return as('dip', !machine)
    case 'fly':
      return as('fly', /dumbbell/.test(eq) && !/incline|decline/.test(n))
    case 'lateral-raise':
      return as('lateral', free && !/lying|leaning/.test(n))
    case 'rear-delt':
      return as('rearFly', free)
    case 'h-pull':
      if (cable || (machine && /seated/.test(n))) return as('cableRow')
      if (/one arm|single/.test(n)) return as('oneRow', free)
      return bar ? as('row', !/t-bar|t bar/.test(n)) : as(free ? 'oneRow' : 'row', false)
    case 'v-pull':
      if (/pulldown|pull down/.test(n)) return as('pulldown')
      return as('pullup', !machine)
    case 'biceps':
      return bar || /ez/.test(eq)
        ? as('barCurl', !/preacher|drag|lying|spider/.test(n))
        : as('curl', free && !/concentration|preacher|incline|lying|spider/.test(n))
    case 'triceps':
      return as('pushdown', cable && /push\s?-?down/.test(n))
    case 'core-flex':
      return /leg|knee|hip/.test(n)
        ? as('legRaise', !/hanging|captain|vertical/.test(n))
        : as('crunch', /crunch|sit/.test(n) && body)
    case 'core-anti':
      return as('plank', false)
    case 'carry':
      return as('carry')
    case 'cardio':
      return as('run', /run|treadmill|jog/.test(n))
  }
  if (/pullover/.test(n)) return as('fly', false)
  if (/upright row|front raise/.test(n)) return as('lateral', false)
  if (/curl/.test(n)) return as(bar ? 'barCurl' : 'curl', false)
  if (/press/.test(n)) return as(ex.bp === 'chest' ? 'bench' : 'dbPress', false)
  if (/twist|side bend|oblique|crunch|sit-?up/.test(n) || ex.bp === 'waist')
    return as('crunch', false)
  if (/jump|burpee|jack|step/.test(n)) return as('airSquat', false)
  if (ex.bp === 'back') return as(cable ? 'cableRow' : 'row', false)
  if (ex.bp === 'chest') return as('pushup', false)
  if (ex.bp === 'shoulders') return as('lateral', false)
  if (ex.bp === 'upper legs') return as('airSquat', false)
  if (ex.bp === 'cardio') return as('run', false)
  return as('ready', false)
}
