import type { MoveId } from '@/coach3d/moves'

export interface Cues {
  /** Set up, do it, come back. */
  steps: [string, string, string]
  /** The mistake most people make. */
  watch: string
}

/* How to do each movement the coach can show, in the words you would hear on a gym floor. */
export const CUES: Partial<Record<MoveId, Cues>> = {
  squat: {
    steps: [
      'Bar on your upper back, feet a little wider than your hips, toes slightly out.',
      'Breathe in, brace, and sit down between your heels until your thighs are level.',
      'Push the floor away and stand up tall, chest and hips rising together.',
    ],
    watch: 'If your heels lift, go a little lighter and keep the weight on your whole foot.',
  },
  goblet: {
    steps: [
      'Hold the weight against your chest with both hands, elbows pointing down.',
      'Sit down between your knees, keeping the weight close and your chest up.',
      'Drive through your whole foot to stand, and squeeze your glutes at the top.',
    ],
    watch: 'If the weight pulls you forward, bring it closer to your chest.',
  },
  airSquat: {
    steps: [
      'Feet shoulder width apart, arms out in front for balance.',
      'Send your hips back and down as if a low chair were behind you.',
      'Stand up tall, knees following your toes the whole way.',
    ],
    watch: 'Do not let your knees fall inwards. Push them out over your little toes.',
  },
  deadlift: {
    steps: [
      'Bar over the middle of your feet, shins close, hands just outside your knees.',
      'Flatten your back, pull the slack out of the bar, then push the floor away.',
      'Stand tall, then send your hips back and lower the bar down your legs.',
    ],
    watch: 'Do not jerk it off the floor. The bar should stay against your legs all the way.',
  },
  rdl: {
    steps: [
      'Stand tall holding the weight, knees soft and shoulders back.',
      'Push your hips back and slide the weight down your thighs until your hamstrings stop you.',
      'Bring your hips forward to stand. Your back never changes shape.',
    ],
    watch: 'This is hips back, not a bend down. Stop where the stretch stops, often mid-shin.',
  },
  lunge: {
    steps: [
      'Take a long step and stand tall, weight on your front foot.',
      'Drop straight down until your back knee almost touches the floor.',
      'Push through your front heel to come up.',
    ],
    watch: 'If you wobble, step a little wider, as if on train tracks and not a tightrope.',
  },
  legPress: {
    steps: [
      'Back and hips flat on the pad, feet shoulder width apart on the plate.',
      'Lower until your knees are bent to about a right angle.',
      'Push through your whole foot, and stop just before your knees lock.',
    ],
    watch: 'If your hips roll off the pad, you have gone too deep for today.',
  },
  legExt: {
    steps: [
      'Line up your knees with the pivot of the machine, pad on your lower shins.',
      'Straighten your legs and hold the top for a moment.',
      'Lower slowly, for about three seconds.',
    ],
    watch: 'No swinging. If you have to kick it up, take a plate off.',
  },
  hamCurl: {
    steps: [
      'Knees in line with the pivot, pad just above your heels.',
      'Curl your heels towards you as far as they go.',
      'Let them back slowly until your legs are almost straight.',
    ],
    watch: 'Keep your hips down. When they lift, your back is doing the work.',
  },
  hipThrust: {
    steps: [
      'Shoulder blades on the bench, bar over your hips, feet flat.',
      'Tuck your chin and lift your hips until your body is level from knees to shoulders.',
      'Squeeze your glutes for a second, then lower with control.',
    ],
    watch: 'Finish with your glutes, not by arching your lower back.',
  },
  calf: {
    steps: [
      'Balls of your feet on the edge, heels hanging free.',
      'Rise as high as you can and hold it for a second.',
      'Lower until you feel a stretch, and pause before the next one.',
    ],
    watch: 'Bouncing takes the work away. Slow at the bottom, still at the top.',
  },
  bench: {
    steps: [
      'Eyes under the bar, shoulder blades pulled together, feet flat on the floor.',
      'Lower the bar to the middle of your chest, elbows a little tucked.',
      'Press up and slightly back until your arms are straight.',
    ],
    watch: 'Do not bounce it off your chest. Touch, then press.',
  },
  dbBench: {
    steps: [
      'Lie back with the dumbbells above your chest, shoulder blades together.',
      'Lower them beside your chest until your elbows are just under the bench.',
      'Press up and bring them close together, without knocking them.',
    ],
    watch: 'Keep your wrists straight above your elbows the whole way.',
  },
  incline: {
    steps: [
      'Set the bench to a low slope, about 30 degrees, and sit back into it.',
      'Lower the weight to your upper chest with your elbows a little tucked.',
      'Press up until your arms are straight above your shoulders.',
    ],
    watch: 'Too steep and it becomes a shoulder press. A low slope is enough.',
  },
  pushup: {
    steps: [
      'Hands a little wider than your shoulders, body straight from head to heels.',
      'Lower your chest to just above the floor, elbows at about 45 degrees.',
      'Push the floor away until your arms are straight.',
    ],
    watch: 'If your hips sag, do them with your hands on a bench until you are stronger.',
  },
  press: {
    steps: [
      'Bar on your upper chest, hands just outside your shoulders, glutes tight.',
      'Press straight up, moving your head back a little to let the bar pass.',
      'Lock out above your head, then lower to your chest with control.',
    ],
    watch: 'Leaning back turns it into a chest press. Squeeze your glutes to stay upright.',
  },
  dbPress: {
    steps: [
      'Dumbbells at ear height, palms forward, elbows under your hands.',
      'Press up until your arms are straight, without shrugging.',
      'Lower to ear height over about two seconds.',
    ],
    watch: 'Keep your ribs down. If your back arches, the weight is too heavy.',
  },
  dip: {
    steps: [
      'Hold yourself up with straight arms, shoulders away from your ears.',
      'Lean forward a little and lower until your upper arms are level.',
      'Push down hard to come back up.',
    ],
    watch: 'Stop at level. Going deeper only strains the front of your shoulders.',
  },
  fly: {
    steps: [
      'Arms above your chest, elbows slightly bent, palms facing each other.',
      'Open your arms wide until you feel your chest stretch.',
      'Bring them back together as if hugging a tree.',
    ],
    watch: 'Your elbows keep the same bend. When they move, it has become a press.',
  },
  lateral: {
    steps: [
      'Stand tall, dumbbells at your sides, a small bend in your elbows.',
      'Lift out to the sides until your arms are level with your shoulders.',
      'Lower slowly. That half counts as much as the lift.',
    ],
    watch: 'If you have to swing, go lighter. Small weights are normal here.',
  },
  pushdown: {
    steps: [
      'Stand close to the cable, elbows pinned to your sides.',
      'Push down until your arms are straight, and squeeze.',
      'Let it up slowly until your forearms are just above level.',
    ],
    watch: 'Only your forearms move. If your elbows drift forward, take some off.',
  },
  row: {
    steps: [
      'Hinge forward with a flat back, bar hanging under your shoulders.',
      'Pull the bar to your lower ribs, leading with your elbows.',
      'Lower until your arms are straight, without standing up.',
    ],
    watch: 'If your chest rises with every rep, your legs are helping. Go a little lighter.',
  },
  oneRow: {
    steps: [
      'One hand and knee on the bench, back flat, dumbbell hanging.',
      'Pull your elbow up towards your hip and squeeze your shoulder blade in.',
      'Lower until your arm is long and you feel a stretch.',
    ],
    watch: 'Keep your shoulders level. Do not twist to get it higher.',
  },
  cableRow: {
    steps: [
      'Sit tall, knees soft, arms long and shoulders reaching forward a little.',
      'Pull the handle to your stomach and squeeze your shoulder blades together.',
      'Take two seconds to let it back.',
    ],
    watch: 'Your body stays still. Rocking back and forth takes the work off your back.',
  },
  pullup: {
    steps: [
      'Hang with your hands a little wider than your shoulders.',
      'Pull your elbows down to your sides until your chin is over the bar.',
      'Lower all the way until your arms are long.',
    ],
    watch: 'No kicking. If you cannot do five, use a band or the assisted machine.',
  },
  pulldown: {
    steps: [
      'Thighs tight under the pad, hands a little wider than your shoulders.',
      'Pull your elbows down to your sides until the bar reaches your upper chest.',
      'Take two seconds to let it back up, arms long at the top.',
    ],
    watch: 'Leaning far back turns it into a row. Keep your chest still.',
  },
  rearFly: {
    steps: [
      'Hinge forward with a flat back, arms hanging under your shoulders.',
      'Open your arms out to the sides, leading with your elbows.',
      'Squeeze for a moment, then lower slowly.',
    ],
    watch: 'Keep your neck long. If you shrug, your traps take over.',
  },
  curl: {
    steps: [
      'Stand tall, elbows at your sides, palms forward.',
      'Curl the weight up without moving your elbows.',
      'Lower over about three seconds until your arms are straight.',
    ],
    watch: 'If you lean back to lift it, it is too heavy to grow your arms.',
  },
  barCurl: {
    steps: [
      'Hold the bar at shoulder width, elbows close to your sides.',
      'Curl it up in an arc until your forearms are nearly upright.',
      'Lower slowly until your arms are straight.',
    ],
    watch: 'Your elbows stay put. When they swing forward, your shoulders are lifting.',
  },
  shrug: {
    steps: [
      'Stand tall with the weight at your sides, arms long.',
      'Lift your shoulders straight up towards your ears and hold for a second.',
      'Lower them all the way down.',
    ],
    watch: 'Straight up and down. Rolling your shoulders adds nothing.',
  },
  crunch: {
    steps: [
      'Lie down with your knees bent and your hands light behind your head.',
      'Curl your shoulders off the floor, ribs moving towards your hips.',
      'Lower slowly without dropping your head.',
    ],
    watch: 'Do not pull on your neck. Keep a fist of space under your chin.',
  },
  plank: {
    steps: [
      'Elbows under your shoulders, body straight from head to heels.',
      'Squeeze your glutes and pull your ribs down.',
      'Breathe normally and stay level.',
    ],
    watch: 'When your hips sag, the set is over. A short, tight plank beats a long, loose one.',
  },
  legRaise: {
    steps: [
      'Lie flat with your legs straight, hands under your hips.',
      'Lift your legs until they point to the ceiling.',
      'Lower them slowly, and stop before your back lifts off the floor.',
    ],
    watch: 'Press your lower back down. If it lifts, bend your knees.',
  },
  carry: {
    steps: [
      'Pick up the weights with a flat back and stand tall.',
      'Walk with short, quick steps, shoulders down and back.',
      'Put them down the way you picked them up.',
    ],
    watch: 'Do not lean to either side. Pretend you are balancing a book on your head.',
  },
  run: {
    steps: [
      'Stand tall and lean forward slightly from your ankles.',
      'Take short, quick steps, landing under your body.',
      'Keep your hands loose and your shoulders low.',
    ],
    watch: 'If you cannot say a short sentence, it is too fast for an easy run.',
  },
  walk: {
    steps: [
      'Stand tall and look ahead, not at your feet.',
      'Swing your arms and push off from your toes.',
      'Pick a slope or a pace that makes you breathe a little faster.',
    ],
    watch: 'On a treadmill, do not hold the rails. It takes most of the work away.',
  },
}
