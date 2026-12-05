// Line banks for Rosalind's room and the date beats (1036/1037). Everything here
// stays non-graphic: kissing, banter and innuendo only. The 18+ banks may swear
// and be bawdy-suggestive; the clean banks are warm and playful. Callers pass a
// line through game._pick (no immediate repeats) and game._useName (so "hero"
// becomes the player's name once she knows it).

// Patrons below the floor razzing the noise (the on-screen caption + offscreen voice).
export const NOISE_CLEAN = [
  'Gods, listen to that racket. What ARE they doing up there?',
  'Someone fetch a mop for the ceiling.',
  "That's either love or a bar brawl. Can't tell which.",
  'Keep it down up there, some of us are trying to drink!',
  'Is the chandelier supposed to swing like that?',
  "Magda, the ceiling's doing a jig again.",
  'Either somebody is rearranging furniture or somebody is very happy.',
  'Dust is falling in my ale. Dust! In my ale!',
  "I've heard quieter thunderstorms.",
  'Nobody tell the bard. He will write a song about it.',
  'Someone up there is having a better night than me.',
  'The beams are creaking. Not complaining, just noting.',
  'Pay no mind, lads. Young love, loud floorboards.',
  'Ten coppers says the bed frame does not survive the week.',
];
export const NOISE_CRUDE = [
  "Bloody hell, they're going at it like rabbits up there.",
  'Oi! We can HEAR you! Save some for the honeymoon!',
  "That ceiling's about to cave in. Get a room. Oh, wait.",
  "Louder! The dead two towns over haven't heard you yet!",
  "Somebody's getting their money's worth up there!",
  'Is it just me, or is that bed frame begging for mercy?',
  "Magda, put it on the hero's tab. The entertainment, I mean.",
  'Give the poor floorboards a break, you animals!',
  "Whatever they're doing, I want what they're having.",
  'Fifty gold says that is NOT a bar brawl up there.',
  "Right, that's it, I'm drinking faster. I can't hear myself think.",
  'Rosalind! Keep it down! Some of us have SOULS!',
  "Gods' teeth, the plaster is raining on my stew.",
  "Told you she'd pick the new one. Pay up, Garrick.",
];

// She pulls you in (the on-screen scene opener).
export const PULL_ADULT = [
  "*laughs softly* Come here, then. Don't be shy.",
  'Enough talking, hero. Come here.',
  '*hooks a finger in your collar* There you are.',
  "Closer. I won't bite. Hard.",
  "Stop looking at the door, love. I'm the one worth looking at.",
  '*tugs you in by the hand* Mmm. Good. Stay.',
];
export const PULL_CLEAN = [
  'Come here, you. Just come here.',
  '*smiles and tugs your hand* Closer, hero.',
  "Don't hover by the door. Come in.",
  "There you are. I was starting to think you'd lost your nerve.",
  '*pulls you gently in* Stay with me a moment.',
  "Come on then, hero. I won't bite.",
];
// The line after the kiss lands.
export const SEX_KISS = [
  "*kisses you* C'mere, you...",
  'Mmm. Worth the wait.',
  '*breathless* Well. That was something.',
  "Do that again and I won't let you leave.",
  'Gods. You kiss like you mean it.',
  "*grins against your mouth* Trouble. That's what you are.",
];

export const KISS_GOODNIGHT = [
  '*soft kiss* Mmm. Sweet dreams, you.',
  '*kisses your cheek* Goodnight, hero.',
  'Sleep well, love. I will be right here.',
  '*soft kiss* There. Now you have something to dream about.',
  "Goodnight, you. Don't let the bed bugs bite. Unless they're me.",
  '*smiles sleepily* Mmm. Goodnight.',
];
export const SLEEP_HOLD = [
  "Just hold me a while. It's been a long day.",
  'Stay close. The nights are cold up here.',
  'Mmm. Arm around me, hero. Yes, like that.',
  "No funny business. Just... stay. I'd like that.",
  "I'm too tired to be clever. Hold me instead.",
  'Come here. Be warm for me.',
];
export const GETS_UP = [
  'Mmm, I should get up... you can stay, though.',
  "Can't lie abed all day. Don't you move, love.",
  "Up I get. Someone's got to keep this place honest.",
  '*stretches* Right. The ale will not pour itself. Stay put.',
  'Five more minutes, then I am a woman of duty. Stay.',
  "I'll just be over here. Keep the bed warm for me.",
];
export const BEATS_ADULT = [
  "Mmm, finally alone. Door's locked, hero.",
  'Alone at last. I thought Magda would never look away.',
  'Well. Here we are. Look at you, in my room.',
  "Lock's on. The whole tavern can mind its own business.",
  '*leans on the door* Now then. What shall we do with you?',
  "Don't just stand there. Take it all in. It's not much, but it's mine.",
];
export const BEATS_CLEAN = [
  'Finally, a little privacy.',
  'Here we are. Mind the rug, it bites.',
  'My little kingdom. Make yourself at home.',
  "It's not much, but the bed's soft and the door locks.",
  '*sits on the edge of the bed* Quiet, at last.',
  'Well. Welcome to my room, hero.',
];
export const ENTER_ROOM = [
  "This way, hero, my room's just down the hall.",
  'Almost there. Third door on the end. Keep up, hero.',
  'Down the hall, love. Try not to trip on the rug.',
  'Mind the boards, they creak. This way.',
  '*glances back with a grin* Still with me, hero?',
  "Not far now. The lamp's already lit for us.",
];
export const COME_ON_UP = [
  'Come on, hero, upstairs with me. *takes your hand*',
  '*tugs your hand toward the stairs* This way, hero.',
  "Up we go. Don't dawdle, love.",
  'Follow me, hero. And try to look innocent.',
  "Stairs, hero. They're right there. Hold my hand.",
  '*smiles over her shoulder* Come on up.',
];

// The morning after.
export const AFTERGLOW_WARM_ADULT = [
  "Mmm... you're trouble, you know that? Stay a while.",
  "Gods. Come back to bed, I'm not nearly done with you.",
  "That was worth every drink. Don't you dare leave yet.",
  'Well. THAT was a night. Come here, you.',
  '*stretches against you* Morning. Tell me you are not going anywhere.',
  "I haven't slept that badly or enjoyed it so much in years.",
  "Look at the state of these sheets. Magda's going to charge us.",
  "Hello, trouble. I'd say good morning, but it's been a very good night.",
  'If you leave now, hero, I will follow you into the dungeon.',
  '*hides her smile in the pillow* Do not look at me like that.',
];
export const AFTERGLOW_WARM_CLEAN = [
  'That was lovely. Stay a while?',
  'Mmm. Come here, stay a bit longer.',
  'I could get used to waking up to you. Stay.',
  '*sleepy smile* Morning, you. Sleep well?',
  "Don't go yet. The sheets are warm and the world can wait.",
  'You stayed. I half expected you to sneak out at dawn.',
  "Look at that sun. It can't have us yet.",
  "Good morning, hero. I've decided I like you.",
  'Mmm. Five more minutes. Stay.',
  'Nobody ever stays. I am glad you did.',
];
export const AFTERGLOW_COOL = [
  'Well. That happened. *stretches*',
  'Not bad, stranger. Not bad at all.',
  '*yawns* Morning. There is water by the bed.',
  'Morning. Do not get any ideas about breakfast.',
  "Well, you're still here. That's a start.",
  '*sits up and squints at the light* Is it always this bright?',
];

// Pillow talk fallback when the dialogue model is unreachable.
export const PILLOW_TALK = [
  "I grew up two villages east. Ran from a dull betrothal and never looked back.",
  "Magda took me in years ago. Now I know everyone's secrets and keep most of them.",
  'A travelling player, once. The road got lonely; here the audience buys me drinks.',
  'I used to steal apples from the abbot. He pretended not to notice for six years.',
  "My mother sang while she baked. I can't smell bread without humming.",
  'What do you miss most about home, hero? Truly. Not the polite answer.',
  'I once talked a goblin out of robbing me. He ended up carrying my bags.',
  "There's a spot on the roof where you can see three valleys. I'd show you, one day.",
  'Tell me something you have never told anyone downstairs.',
  'I keep a jar of coppers under this bed. Someday I will buy a boat. Ask me why a boat.',
];

// Dice (1036): per-round and match reactions from her point of view.
export const DICE_INTRO = [
  'Dice? Oh, you are on, hero. Best of three. Loser buys the next round.',
  '*produces a pair of worn dice* I never lose. Never. Well. Rarely.',
  'Best of three, love. And no breathing on them.',
  "A gambler, are you? Let's see what luck thinks of you.",
  '*rattles the dice in her fist* Ready to lose gracefully?',
  'Dice at my table? Brave. Roll first.',
];
export const DICE_HER_ROUND_WIN = [
  'Ha! Look at that. Luck is on my side tonight.',
  'Mine is higher. Do try to keep up.',
  '*grins* The dice adore me.',
  "Ooh, that's gotta sting.",
  'Point to me, love.',
  "Don't look so glum. It's only coin. And pride.",
];
export const DICE_HER_ROUND_LOSE = [
  "Oh, you cheat! No, you don't. Blast.",
  '*scowls at the dice* Traitors.',
  'Hmph. Beginner\'s luck.',
  'Fine. Fine! One round to you.',
  "That roll's cursed. I want a new one.",
  '*narrows her eyes* Do that again and I will search your sleeves.',
];
export const DICE_HER_MATCH_WIN = [
  'And THAT is how it is done. Bow to your champion.',
  "Told you I never lose. You'll be telling this story in the dungeon for years.",
  '*dances in her seat* Winner! Winner! Buy me something shiny.',
  "Sweet, sweet victory. Don't take it personally, hero.",
  'I would say better luck next time, but I enjoy this too much.',
  'Match to Rosalind. Write it on the wall, Magda!',
];
export const DICE_HER_MATCH_LOSE = [
  "Well, I'll be. You beat me. Marry me. No, wait, buy me a drink first.",
  '*slaps the table, laughing* Beaten by a hero. I shall never live it down.',
  'You, sir or madam, are a menace. A delightful one.',
  'Ha! Fair and square. I hate it. I love it. I hate it.',
  "Lucky, lucky you. I'll want a rematch.",
  '*raises her mug* To the better roller. Just this once.',
];
export const DICE_HER_MATCH_WIN_RUDE = [
  'Ha! Take that, you gorgeous idiot. Another round, loser?',
  "Bloody hell, I'm good. Bow, hero, bow!",
  "And THAT'S how a bloody legend does it. Buy me a drink.",
  'Beaten by a barmaid. Wear it like a medal, love.',
];
export const DICE_HER_MATCH_LOSE_RUDE = [
  'Piss and vinegar! Fair play, hero. Fair bloody play.',
  "Oh, you absolute bastard. That was beautiful.",
  'Damn it all! Rematch. Right now. Do not move.',
  'Cheating sod. I adore you. Pour me another.',
];
export const DICE_PLAYER_BRAG = [
  'Beat you fair and square.',
  'The dice and I have an understanding.',
  'Luck favours the bold. And the handsome.',
];

// Dance (1036).
export const DANCE_ASK = [
  'A dance? In THIS place? *laughs* Oh, go on then.',
  "Dance with you, hero? Mm. I'd like that.",
  '*sets down her mug* Lead the way. I will tell you when you step on my feet.',
  "Nobody's ever asked me to dance here. Hold my hand.",
  'You are full of surprises. Come, by the fire.',
];
export const DANCE_MID = [
  'Mm. You can actually do this.',
  "Don't stop. The fire's lovely and so is this.",
  '*rests her head briefly on your shoulder* Slower. Just like that.',
  'Look at us. The whole room is watching.',
  "I'd forgotten what this felt like. Keep going.",
];
export const DANCE_END = [
  'Thank you, hero. That was lovely.',
  '*curtsies* You dance better than you fight. Probably.',
  'Back to my seat, before Magda starts charging admission.',
  'Mmm. My feet are still alive. A first.',
  'Come on. Another drink, and then another dance, if you behave.',
];

// Song by the hearth (1036). ASK is her reply when you suggest it; VERSES are
// the three beats while she hums (first, second, last); END closes the beat.
export const SONG_ASK = [
  'A song? Oh, I only know the sad ones. Come by the fire.',
  '*laughs* You want me to sing? Sit with me, then. By the hearth.',
  "I haven't sung for anyone in years. Don't tell Magda. Come on.",
  'Fine. One song. If you laugh I stop.',
  '*tucks her hair back* The fire does make my voice braver. Walk with me.',
];
export const SONG_ASK_AGAIN = [
  'The same one again? You are sentimental. Come on.',
  'Another song? I have learned a new verse just for you.',
  '*grins* You liked it, then. By the fire again.',
];
export const SONG_VERSE_1 = [
  '*hums low* "The lamps burn late in Ashgate Lane..."',
  '*sings softly* "Oh, the river keeps what the river takes..."',
  '*a thin, clear voice* "Down by the hearth where the lost ones rest..."',
  '*hums, eyes on the flames* "Sleep, little ember, sleep..."',
];
export const SONG_VERSE_2 = [
  '*the tune climbs* "...and she waited, and she waited, till the morning came."',
  '"...so pour me one more and I will stay..."',
  '*sways a little* "...for the road is long and the fire is warm..."',
  '"...hold my coat and hold my heart, and I will sing the rest."',
];
export const SONG_VERSE_3_WARM = [
  '*glances at you on the last line* "...and the stranger by the fire stayed."',
  '*softly, to you* "...and I never knew your name, but I knew your hands."',
  '*the last note lingers* "...come home, come home to me."',
];
export const SONG_VERSE_3_COOL = [
  '*finishes briskly* "...and that is the whole of it. Applause is optional."',
  '*the last note wobbles* "...and so it goes. Do not look at me like that."',
  '*clears her throat* "...and the end. Ahem."',
];
export const SONG_END_WARM = [
  'There. Now you know a secret about me.',
  '*quietly* Thank you for listening. Nobody listens.',
  'You stayed for the whole thing. I am keeping you.',
  "That one was for you, hero. Don't let it go to your head.",
];
export const SONG_END_COOL = [
  'Right. That is enough singing for a year.',
  'Well? No heckling? Remarkable.',
  'Back to my seat, before I embarrass us both.',
];

// A walk to the window to see the town lights (1036).
export const WINDOW_ASK = [
  'The window? Aye, let us see what the town is up to.',
  "Come, look. The lamps are lovely from here, I always think so.",
  '*takes your arm* Let me show you my favourite view.',
  'Away from the noise for a minute? Good idea.',
  "Oh, go on. Magda won't miss us for a moment.",
];
export const WINDOW_ASK_AGAIN = [
  'The window again? Fine, but you are taking me somewhere warm next time.',
  '*smiles* You remember it is my favourite. Come.',
];
export const WINDOW_MID = [
  'See the lamps? That one is the baker. That one is the smith, never sleeping.',
  'Every light is somebody still awake. I like to guess what keeps them up.',
  'Look how small it all is from here. The whole world, in a window.',
  'When I was new here I counted the lights every night. Forty one, once.',
  'Quiet, isn\'t it? Like the town is holding its breath.',
  'Some nights I swear I can hear the dungeon breathing under the lamps.',
];
export const WINDOW_MID_WARM = [
  '*leans her shoulder against yours* This is better with company.',
  'I have watched this window alone a long time. It is nicer like this.',
  '*quietly* Stay a moment. Just a moment longer.',
];
export const WINDOW_END = [
  'Right. Back to the noise.',
  '*squeezes your hand once* Thank you for looking with me.',
  'Come on, before somebody steals our seats.',
  'The lights will be there tomorrow. So will I.',
];

// What she remembers: said instead of the plain ask when the room's memory holds
// the matching fact (see _dateMemoryLine). {1} is replaced by a short fact.
export const REMEMBER_TOAST = [
  'You are the one who raised a mug to me, aren\'t you. I am still smiling about it.',
  '*touches her mug* After that toast, how could I say no?',
];
export const REMEMBER_UPSTAIRS = [
  'After the last time, hero, you can ask me anything.',
  '*a private smile* I have not stopped thinking about that room.',
];
export const REMEMBER_DANCE = [
  'My feet still remember our dance.',
  'You owe me for the toes you trod on last time.',
];
export const REMEMBER_DICE = [
  'I have been practising my rolls since you beat me. Or since I beat you. One of us.',
];
