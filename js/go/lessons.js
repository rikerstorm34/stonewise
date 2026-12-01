// Go lessons: eleven units from the first capture to counting a finished game, in the order
// beginners usually learn (capturing, connecting, illegal points, life and death, ko,
// territory, then techniques). All text and positions are original; every puzzle answer list
// is checked by reading the position out (tests/go.test.js).
// Setups: { gold: [...], blue: [...], toMove: 'gold'|'blue', ko?, hints?, threats? }.

const read = (title, text, board = null) => ({ type: 'read', title, text, board });
const puzzle = (title, level, setup, stages, theme = 'lesson') => ({ type: 'puzzle', title, level, setup, stages, theme });
const stage = (prompt, goal, answer, hint, success, extra = {}) => ({ prompt, goal, answer, hint, success, ...extra });
const play = (title, text, game) => ({ type: 'play', title, text, game });
const G = (kind, more = {}) => ({ kind, ...more });

export const UNITS = [
  {
    title: 'Stones and liberties',
    blurb: 'The board, liberties, capturing and atari.',
    lessons: [
      {
        id: 'G1.1', title: 'Liberties and capturing', summary: 'Take away a stone\'s last liberty and it is captured.',
        steps: [
          read('The board and the stones', [
            'Go is played on the points where the lines cross. In this section the board has 9 lines each way: the size most people learn on. Gold moves first, then the players take turns placing one stone each. Stones never move once placed.',
            'The empty points right next to a stone along the lines are its liberties. A stone in the middle has four, a stone on the edge three, and a stone in the corner only two. On the board, the four marked points are the liberties of the Gold stone at C3.',
            'Points are named by column and row: columns A to J (there is no I) from the left, rows 1 to 9 from the bottom.',
          ], { gold: ['C3'], blue: ['G7'], hints: ['C4', 'B3', 'D3', 'C2'] }),
          read('Capturing', [
            'When the other side fills every liberty of a stone, that stone is captured: it is taken off the board and kept as a prisoner.',
            'Here the Blue stone at E5 has only one liberty left, at E4 (marked). If Gold plays there, the Blue stone is captured.',
          ], { gold: ['D5', 'E6', 'F5'], blue: ['E5'], threats: ['E4'] }),
          puzzle('Take the stone', 1, { gold: ['D5', 'E6', 'F5', 'C3'], blue: ['E5', 'G4'], toMove: 'gold' }, [
            stage('You are Gold. The ringed Blue stone has one liberty left. Capture it.', G('captureNow', { target: 'E5' }), 'E4',
              'Find the one empty point next to the Blue stone.', 'Captured: the stone comes off the board.'),
          ]),
          puzzle('On the edge', 1, { gold: ['D1', 'F1', 'C3'], blue: ['E1', 'G3'], toMove: 'gold' }, [
            stage('You are Gold. A stone on the edge has fewer liberties. Capture the ringed stone.', G('captureNow', { target: 'E1' }), 'E2',
              'The edge counts as a wall. Which liberty is left?', 'Captured. Stones on the edge are easier to capture.'),
          ]),
          puzzle('Two at once', 1, { gold: ['C5', 'D6', 'E6', 'F5', 'D4'], blue: ['D5', 'E5', 'G3'], toMove: 'gold' }, [
            stage('You are Gold. Stones that touch along the lines form a chain and share their liberties. Capture both Blue stones.', G('captureNow', { target: 'D5' }), 'E4',
              'Count the liberties of the pair together: only one is left.', 'Both captured at once.'),
          ]),
        ],
      },
      {
        id: 'G1.2', title: 'Atari', summary: 'One liberty left: run, or lose the stones.',
        steps: [
          read('Atari', [
            'A stone or chain with only one liberty left is in atari: it will be captured next move unless its owner does something.',
            'The usual answer is to extend: play on the last liberty yourself. The chain gets longer and gains liberties. Another answer is to capture one of the stones that is attacking you.',
          ]),
          puzzle('Atari!', 1, { gold: ['D5', 'E6'], blue: ['E5', 'C3'], toMove: 'gold' }, [
            stage('You are Gold. Put the ringed Blue stone in atari (leave it one liberty).', G('atari', { target: 'E5' }), 'F5',
              'The Blue stone has two liberties. Take one of them.', 'Atari: Blue must run or lose the stone.', { accept: ['E4', 'F5'] }),
          ]),
          puzzle('Run!', 1, { gold: ['E5', 'C7'], blue: ['D5', 'E6', 'F5', 'G3'], toMove: 'gold' }, [
            stage('You are Gold. Your ringed stone is in atari. Save it.', G('save', { target: 'E5' }), 'E4',
              'Play on your stone\'s last liberty.', 'Saved: your two stones now have three liberties.'),
          ]),
          puzzle('Save by capturing', 2, { gold: ['E5', 'D4', 'E3', 'C7'], blue: ['D5', 'E6', 'E4', 'G5', 'F6', 'B3'], toMove: 'gold' }, [
            stage('You are Gold. Your ringed stone is in atari, and running to F5 doesn\'t help. Find another way to save it.', G('save', { target: 'E5' }), 'F4',
              'One of the attacking Blue stones is in atari itself.', 'Capturing the Blue stone at E4 gives your stone its liberties back.'),
          ]),
          play('The capture game', 'A classic way to start: the first player to capture a stone wins. Play Pip. Look for ataris, and run when your stones are in atari.', { level: 1, side: 'p1', options: { captureGo: 1 } }),
        ],
      },
    ],
  },
  {
    title: 'Connecting and cutting',
    blurb: 'Chains are strong, single stones are weak.',
    lessons: [
      {
        id: 'G2.1', title: 'Connect and cut', summary: 'Stones touching along the lines are connected; diagonal stones can be cut.',
        steps: [
          read('Connected and cut', [
            'Stones of one colour that touch along the lines are connected: they form a chain and live or die together. Stones that only touch diagonally are not connected yet.',
            'Two diagonal stones have two connecting points between them. If your opponent takes one, take the other at once, or your stones are cut apart. Cut stones are weaker: each has fewer liberties and has to be saved on its own.',
          ], { gold: ['D5', 'E4'], blue: [], hints: ['D4', 'E5'] }),
          puzzle('Connect', 1, { gold: ['D5', 'E4', 'C3'], blue: ['E5', 'F6', 'G3'], toMove: 'gold' }, [
            stage('You are Gold. Blue has taken one of the connecting points between your two stones. Connect them.', G('connect', { a: 'D5', b: 'E4' }), 'D4',
              'There were two connecting points. Blue took one.', 'Connected: one chain with plenty of liberties.'),
          ]),
          puzzle('Cut', 1, { gold: ['D5', 'E4', 'C6'], blue: ['D4', 'F5', 'C3'], toMove: 'blue' }, [
            stage('You are Blue. Cut the two Gold stones apart.', G('cut', { a: 'D5', b: 'E4' }), 'E5',
              'You already hold one connecting point. Take the other.', 'Cut: two weak Gold stones instead of one strong chain.'),
          ]),
          play('Capture three', 'Play Pip again: this time the first to capture three stones wins. Keep your stones connected and cut Pip\'s apart.', { level: 1, side: 'p1', options: { captureGo: 3 } }),
        ],
      },
    ],
  },
  {
    title: 'Where you can\'t play',
    blurb: 'No suicide, unless the move captures.',
    lessons: [
      {
        id: 'G3.1', title: 'No suicide', summary: 'A stone with no liberties may not be played, unless it captures.',
        steps: [
          read('Illegal points', [
            'You may not play a stone where it would have no liberties at once. That is called suicide and it is not allowed.',
            'There is one exception: if the stone takes the last liberty of enemy stones, those stones are captured first, and your stone then has liberties. So a move that captures is always allowed.',
            'Here Gold may not play at A1: it would have no liberties and capture nothing, because the Blue stones still have another liberty at C2.',
          ], { gold: ['A3', 'B3', 'C1'], blue: ['A2', 'B2', 'B1'], threats: ['A1'] }),
          puzzle('Fill from the outside', 2, { gold: ['A3', 'B3', 'C1', 'G6'], blue: ['A2', 'B2', 'B1', 'D3', 'E3', 'G2'], toMove: 'gold' }, [
            stage('You are Gold. Capture the ringed Blue stones. Gold can\'t play at A1 yet.', G('capture', { target: 'B2' }), 'C2',
              'Take the liberty you are allowed to take first, before Blue connects out.', 'Atari from the outside. Now a stone at A1 would capture, so it becomes legal.'),
          ]),
          puzzle('Capturing makes it legal', 1, { gold: ['A3', 'B3', 'C2', 'C1', 'D3'], blue: ['A2', 'B2', 'B1', 'E2', 'F3'], toMove: 'gold' }, [
            stage('You are Gold. The ringed Blue stones have one liberty left, at a point surrounded by Blue. Capture them.', G('captureNow', { target: 'B2' }), 'A1',
              'Playing inside is allowed when it captures.', 'Your stone takes the last liberty, so the three Blue stones are captured.'),
          ]),
        ],
      },
    ],
  },
  {
    title: 'Life and death',
    blurb: 'Two eyes live; one eye dies.',
    lessons: [
      {
        id: 'G4.1', title: 'Two eyes', summary: 'A group with two separate eyes can never be captured.',
        steps: [
          read('Eyes', [
            'An eye is an empty point (or a small area) completely surrounded by one player\'s stones. The opponent can only play inside an eye if that captures.',
            'A group with one eye can be captured: the opponent fills the outside liberties, then plays in the eye, capturing everything. But a group with two separate eyes can never be captured, because the opponent would have to fill both eyes at once. Two eyes means life.',
            'The Blue group on the board has two eyes, at A1 and C1. It is alive, however many Gold stones surround it.',
          ], { gold: ['A3', 'B3', 'C3', 'D3', 'E2', 'E1', 'D4'], blue: ['A2', 'B2', 'C2', 'D2', 'B1', 'D1'], hints: ['A1', 'C1'] }),
          puzzle('Make two eyes', 2, { gold: ['A3', 'B3', 'C3', 'D3', 'E3', 'E2', 'E1', 'G5'], blue: ['A2', 'B2', 'C2', 'D2', 'D1', 'F4'], toMove: 'blue' }, [
            stage('You are Blue. Your ringed group has three empty points in a row inside it. Make it live.', G('save', { target: 'B2' }), 'B1',
              'Split the space into two separate eyes.', 'Two eyes, at A1 and C1: the group can never be captured.'),
          ]),
          puzzle('Take the eye away', 2, { gold: ['A3', 'B3', 'C3', 'D3', 'E3', 'E2', 'E1', 'G5'], blue: ['A2', 'B2', 'C2', 'D2', 'D1', 'F4'], toMove: 'gold' }, [
            stage('You are Gold. Stop the ringed Blue group from making two eyes.', G('capture', { target: 'B2' }), 'B1',
              'There is one point that would split the space. Take it first.', 'Now Blue can only make one eye, and the group will be captured.'),
          ]),
        ],
      },
      {
        id: 'G4.2', title: 'False eyes and seki', summary: 'Not every eye is real, and sometimes both sides live.',
        steps: [
          read('False eyes', [
            'An eye is false if the opponent can cut through it: the stones around it are not all connected, and the opponent can put some of them in atari so they must be captured or filled.',
            'A rule of thumb: in the middle of the board an eye is false if the opponent holds two of the four diagonal points; on the edge, one is enough.',
            'On the board, the Blue group seems to have eyes at A1 and C1, but Gold holds D2 diagonal to C1 at the edge. C1 is false: the Blue stone at D1 can be put in atari, and when Blue fills C1 to save it, that eye is gone.',
          ], { gold: ['A3', 'B3', 'C3', 'D3', 'E2', 'D2', 'E1'], blue: ['A2', 'B2', 'C2', 'B1', 'D1'], hints: ['A1'], threats: ['C1'] }),
          read('Seki: living together', [
            'Sometimes neither side can attack: two groups share their last liberties, and whoever plays there puts their own stones in atari. Both groups stay on the board. This is called seki.',
            'Groups in seki are alive. Under area scoring the eyes of a seki group still count for its owner; under territory scoring, points inside a seki count for nobody.',
          ]),
        ],
      },
    ],
  },
  {
    title: 'Ko',
    blurb: 'The rule that stops endless recaptures.',
    lessons: [
      {
        id: 'G5.1', title: 'Ko', summary: 'After a ko capture, the other side must wait one move before taking back.',
        steps: [
          read('What is a ko?', [
            'In some shapes a single stone can capture a single stone, and then be captured straight back, over and over. To stop that, there is the ko rule: you may not make a move that repeats an earlier position of the whole board.',
            'In practice: after your opponent takes a ko, you may not take back at once. Play somewhere else first, ideally a ko threat: a move your opponent must answer. If they answer, you may then retake the ko, and now they must find a threat.',
            'On the board, Gold can capture at F5. Blue may then not recapture at E5 straight away.',
          ], { gold: ['D5', 'E6', 'E4'], blue: ['E5', 'F6', 'G5', 'F4'], hints: ['F5'] }),
          puzzle('Take the ko', 1, { gold: ['D5', 'E6', 'E4', 'C3'], blue: ['E5', 'F6', 'G5', 'F4', 'G3'], toMove: 'gold' }, [
            stage('You are Gold. Capture the ringed stone.', G('captureNow', { target: 'E5' }), 'F5',
              'Find the Blue stone\'s last liberty.', 'Captured. Blue may not take back at E5 on the next move: that would repeat the position.'),
          ]),
          play('Practice game', 'Play Pip in a full game on the 9×9 board. Keep an eye out for ko, and remember: after a ko capture, play elsewhere before you retake.', { level: 1, side: 'p1', options: { scoring: 'area' } }),
        ],
      },
    ],
  },
  {
    title: 'Territory and counting',
    blurb: 'How the game ends and how to count it.',
    lessons: [
      {
        id: 'G6.1', title: 'Territory', summary: 'Surround empty points; borders must be closed.',
        steps: [
          read('Territory', [
            'The goal of Go is to surround more of the board than your opponent. Empty points enclosed only by your stones (and the edge) are your territory.',
            'A border is only finished when it has no gaps. If there is a hole, your opponent can walk in. Stones that are surrounded and can\'t make two eyes are dead: at the end they are removed and count for the side that surrounds them.',
            'On this board Gold has the bottom-left and Blue the top-right. The borders are closed.',
          ], { gold: ['A5', 'B5', 'C5', 'D4', 'E4', 'E3', 'F2', 'F1'], blue: ['A6', 'B6', 'C6', 'D6', 'D5', 'E5', 'F4', 'F3', 'G2', 'G1'] }),
          puzzle('Close the border', 1, { gold: ['A5', 'B5', 'C5', 'D4', 'E3', 'F2', 'F1'], blue: ['A6', 'B6', 'C6', 'D6', 'D5', 'E5', 'F4', 'F3', 'G2', 'G1'], toMove: 'gold' }, [
            stage('You are Gold. There is a hole in your border. Close it before Blue walks in.', G('points', { points: ['E4', 'D3'] }), 'E4',
              'Find the place where your wall has a diagonal gap next to Blue\'s stones.', 'Closed: your territory is safe.', { accept: ['E4', 'D3'] }),
          ]),
        ],
      },
      {
        id: 'G6.2', title: 'Ending and counting', summary: 'Pass, remove dead stones, count.',
        steps: [
          read('Ending the game', [
            'When there are no useful moves left (every border is closed and nothing can be captured), pass instead of playing. When both players pass one after the other, the game ends.',
            'Then the players agree which stones are dead. In this app the bot proposes, the dead stones are marked with a cross, and you can tap a group to change it. If you disagree, resume play and settle it on the board.',
            'Area scoring, the simplest: count your stones on the board plus the empty points they surround. Blue gets 7.5 points of komi for moving second. The higher total wins.',
            'Don\'t pass too early: if a border still has a hole, or a group is in atari, play it first.',
          ]),
          play('Your first counted game', 'Play Pip with area scoring and play the game to the end: pass when nothing useful is left, check the dead stones, and count.', { level: 1, side: 'p1', options: { scoring: 'area' } }),
        ],
      },
    ],
  },
  {
    title: 'Capturing techniques',
    blurb: 'Double atari, ladders, nets and the snapback.',
    lessons: [
      {
        id: 'G7.1', title: 'Double atari', summary: 'Threaten two groups at once.',
        steps: [
          read('Double atari', [
            'A double atari puts two separate enemy chains in atari with one stone. Your opponent can only save one of them, so you capture the other.',
            'Look for a point next to two enemy chains that each have only two liberties.',
          ]),
          puzzle('Double atari', 1, { gold: ['C5', 'D6', 'F6', 'G5', 'C3'], blue: ['D5', 'F5', 'H3', 'B7'], toMove: 'gold' }, [
            stage('You are Gold. Put both Blue stones in atari with one move.', G('doubleAtari'), 'E5',
              'One point touches both Blue stones.', 'Double atari: Blue can only save one stone.'),
          ]),
        ],
      },
      {
        id: 'G7.2', title: 'The ladder', summary: 'Chase a stone in a zigzag to the edge.',
        steps: [
          read('The ladder', [
            'A ladder is a chase: you keep a chain in atari, and each time it runs it gets only two liberties, so you put it in atari again. The chain zigzags across the board until it hits the edge or your stones and is captured.',
            'A ladder only works if nothing is in the way. A stone of the running side on the ladder\'s path (a ladder breaker) gives the chain extra liberties, and the chase fails: then you have run into trouble yourself.',
            'Always read a ladder to the end before you start it: check the diagonal path for stones.',
          ], { gold: ['D5', 'E6', 'F4'], blue: ['E5'], hints: ['F5', 'E4'] }),
          puzzle('Which way?', 2, { gold: ['D5', 'E6', 'F4', 'B2'], blue: ['E5', 'H8'], toMove: 'gold' }, [
            stage('You are Gold. Capture the ringed stone with a ladder. One direction has a Blue stone in the way.', G('capture', { target: 'E5' }), 'F5',
              'Look at the Blue stone at H8: which direction would the chase run toward it?', 'Right: this ladder runs toward the bottom-left, where nothing blocks it.'),
          ]),
          puzzle('Escape through the breaker', 2, { gold: ['D5', 'E6', 'F4', 'E4', 'B2'], blue: ['E5', 'H8'], toMove: 'blue' }, [
            stage('You are Blue. Your ringed stone is in atari. Can it escape?', G('save', { target: 'E5' }), 'F5',
              'Run toward your own stone.', 'The chase heads to H8, where your stone breaks the ladder.'),
          ]),
        ],
      },
      {
        id: 'G7.3', title: 'The net', summary: 'Wrap a stone loosely so it can\'t get out.',
        steps: [
          read('The net', [
            'When a ladder doesn\'t work, a net often does. Instead of giving atari, you play one point away, so that every way out is closed. If the stone runs, it runs into atari.',
            'The net is quieter than atari, but it leaves the stone no escape.',
          ]),
          puzzle('Cast the net', 3, { gold: ['D5', 'E4', 'D6', 'F4', 'B2'], blue: ['E5', 'H8', 'G2'], toMove: 'gold' }, [
            stage('You are Gold. A ladder won\'t work here: the Blue stone at H8 breaks it. Capture the ringed stone anyway.', G('capture', { target: 'E5' }), 'F6',
              'Don\'t give atari. Close the exits one point away.', 'A net: wherever the stone runs, it is caught.'),
          ]),
        ],
      },
      {
        id: 'G7.4', title: 'The snapback', summary: 'Give one stone to take more.',
        steps: [
          read('Snapback', [
            'Sometimes the best way to capture is to sacrifice a stone first. You play inside, where your stone can be captured at once; but capturing it leaves the enemy stones with a single liberty, and you capture them all straight back.',
            'On the board, Gold plays at A1. Blue can capture it with B1, but then the four Blue stones have just one liberty, at A1, and Gold takes them all. If Blue doesn\'t capture, Gold plays B1 and takes them anyway.',
            'This is the snapback. It works when the opponent\'s chain is short of liberties and capturing your stone fills their own last outside liberty.',
          ], { gold: ['A3', 'B3', 'C3', 'D3', 'D2', 'C1', 'D1'], blue: ['A2', 'B2', 'C2'], hints: ['A1'] }),
          play('Practice game', 'Play Juno on the 9×9 board. Look for double ataris, ladders and nets, and read ladders out before starting them.', { level: 2, side: 'p1', options: { scoring: 'area' } }),
        ],
      },
    ],
  },
  {
    title: 'Good shape',
    blurb: 'Connections that are hard to cut.',
    lessons: [
      {
        id: 'G8.1', title: 'Tiger\'s mouth and bamboo joint', summary: 'Two strong connections.',
        steps: [
          read('Tiger\'s mouth', [
            'Three stones around an empty point, like an open mouth, protect that point: if the opponent plays inside, the stone is in atari at once and can be captured.',
            'So a tiger\'s mouth guards a cutting point without filling it, and it reaches further than a solid connection.',
          ], { gold: ['D5', 'E6', 'F5'], blue: [], hints: ['E5'] }),
          read('Bamboo joint', [
            'Two pairs of stones side by side with two empty points between them form a bamboo joint. If the opponent plays in one of the two points, you play the other and stay connected. It can\'t be cut.',
          ], { gold: ['C5', 'C4', 'E5', 'E4'], blue: [], hints: ['D5', 'D4'] }),
          puzzle('Keep the bamboo', 1, { gold: ['C5', 'C4', 'E5', 'E4', 'B2'], blue: ['D5', 'F6', 'G3'], toMove: 'gold' }, [
            stage('You are Gold. Blue played into your bamboo joint. Keep your stones connected.', G('connect', { a: 'C4', b: 'E4' }), 'D4',
              'Play the other point between the pairs.', 'Connected: the joint holds.'),
          ]),
        ],
      },
    ],
  },
  {
    title: 'Eye shapes',
    blurb: 'The vital point decides life or death.',
    lessons: [
      {
        id: 'G9.1', title: 'Vital points', summary: 'Find the point that makes or breaks two eyes.',
        steps: [
          read('Eye space', [
            'Whether a group lives often depends on the shape of the empty space inside it. Three points in a row, three in an L (bent three) and the T shape of four (pyramid four) each have one vital point: whoever plays there first decides.',
            'For three in a row and bent three it is the middle point; for the pyramid four, the centre of the T. A group with four points in a straight line, or an L of four on the side, lives even if the opponent plays first.',
          ]),
          puzzle('Bent three', 2, { gold: ['A4', 'B4', 'C4', 'C3', 'D3', 'D2', 'E2', 'E1', 'G6'], blue: ['A3', 'B3', 'B2', 'C2', 'C1', 'D1', 'F3'], toMove: 'gold' }, [
            stage('You are Gold. Kill the ringed Blue group.', G('capture', { target: 'B2' }), 'A1',
              'The eye space bends. Play at its corner.', 'The vital point: Blue can make only one eye now.'),
          ]),
          puzzle('Pyramid four', 3, { gold: ['A4', 'B4', 'C4', 'D4', 'E4', 'E3', 'E2', 'E1', 'F2', 'F3', 'G6'], blue: ['A3', 'B3', 'C3', 'D3', 'D2', 'D1', 'A2', 'F3'], toMove: 'gold' }, [
            stage('You are Gold. Kill the ringed Blue group.', G('capture', { target: 'B3' }), 'B1',
              'The space is shaped like a T. Play the point that touches the other three.', 'The centre of the T: no two eyes for Blue.'),
          ]),
          play('Practice game', 'Play Juno. When a group is surrounded, look for the vital point of its eye space, for your group and for Juno\'s.', { level: 2, side: 'p1', options: { scoring: 'area' } }),
        ],
      },
    ],
  },
  {
    title: 'Capturing races',
    blurb: 'Count liberties before you fight.',
    lessons: [
      {
        id: 'G10.1', title: 'Capturing races', summary: 'Two groups that can\'t live: whoever has more liberties wins.',
        steps: [
          read('Count the liberties', [
            'When two weak groups are locked together and neither can make two eyes, it becomes a race: each side fills the other\'s liberties, and whoever runs out first is captured.',
            'Count the liberties of both groups before you start. The side with more liberties wins, and if they are equal the player to move wins.',
            'Fill the outside liberties first. Liberties shared by both groups are filled last, because filling them takes a liberty from you too.',
          ]),
          puzzle('Win the race', 3, { gold: ['C1', 'C2', 'C3', 'A4', 'B4', 'A5', 'B5', 'C5'], blue: ['B1', 'B2', 'B3', 'C4', 'D4', 'E4', 'E3', 'E2', 'E1', 'F5'], toMove: 'gold' }, [
            stage('You are Gold. Your three stones on the C line and Blue\'s three on the B line are in a race. Win it.', G('capture', { target: 'B2' }), 'A2',
              'Both sides have three liberties and neither has an eye. Take one of Blue\'s.', 'Three liberties each, and you moved first: you win by one move.', { accept: ['A1', 'A2', 'A3'] }),
          ]),
        ],
      },
    ],
  },
  {
    title: 'Ko fights and the full game',
    blurb: 'Ko threats, the other scoring system and handicap games.',
    lessons: [
      {
        id: 'G11.1', title: 'Ko threats', summary: 'Win a ko by making threats elsewhere.',
        steps: [
          read('Ko threats', [
            'When an important ko starts, both players need ko threats: moves elsewhere so strong that the opponent must answer them instead of ending the ko.',
            'Good threats are ataris, threats to cut a weak group, or moves that threaten to invade territory. Each threat you make uses up a chance, so start counting your threats before you start the ko.',
            'If your opponent ignores your threat to finish the ko, you carry out the threat: the trade decides who came out ahead.',
          ]),
        ],
      },
      {
        id: 'G11.2', title: 'Territory scoring and handicap', summary: 'The other way to count, and evening out a game.',
        steps: [
          read('Territory scoring', [
            'Territory scoring counts the empty points you surround, plus every stone you captured: prisoners taken during the game and dead stones removed at the end. Stones on the board don\'t count themselves.',
            'Komi under territory scoring is 6.5. Almost every game ends with the same winner under both systems. Two differences: under territory scoring a move inside your own territory costs you a point, and the eyes of a group in seki count for nobody.',
          ]),
          read('Handicap stones', [
            'Go evens out games between players of different strength with handicap stones: the weaker player takes Gold and starts with extra stones on fixed points (C3 and G7 for two stones, then G3, C7 and E5). Blue moves first, and komi drops to half a point.',
            'On 9×9 each handicap stone is worth a lot. If a bot beats you easily, take two or three stones; if you win easily, take fewer or move up a level.',
          ], { gold: ['C3', 'G7', 'G3'], blue: [] }),
          play('A handicap game', 'Play Ludo (Level 3) with three handicap stones and territory scoring. Use the stones: build territory around them and attack Ludo\'s stones from strength.', { level: 3, side: 'p1', options: { scoring: 'territory', handicap: 3, hcapFor: 'you' } }),
        ],
      },
    ],
  },
];
