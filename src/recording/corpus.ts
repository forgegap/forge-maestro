export type Prompt = { id: string; text: string; style: string; cue?: string; direction?: string; coverage?: string };
export type RecordingLevel = "quick" | "balanced" | "quality" | "professional";

export const referencePrompts: Prompt[] = [
  { id: "R001", text: "I think we can make that work if we start early tomorrow.", style: "Neutral" },
  { id: "R002", text: "There are three things I want to go over before the call.", style: "Neutral" },
  { id: "R003", text: "I'll put the notes in the folder and send you the link after lunch.", style: "Neutral" },
  { id: "R004", text: "I think we can make that work if we start early tomorrow.", style: "Upbeat" },
  { id: "R005", text: "There are three things I want to go over before the call.", style: "Upbeat" },
  { id: "R006", text: "We got the green light! I can finally show you what we've been building.", style: "Upbeat" },
  { id: "R007", text: "I think we can make that work if we start early tomorrow.", style: "Surprised" },
  { id: "R008", text: "There are three things I want to go over before the call.", style: "Surprised" },
  { id: "R009", text: "Wait, you finished the whole thing this morning?", style: "Surprised" },
  { id: "R010", text: "I think we can make that work if we start early tomorrow.", style: "Reassuring" },
  { id: "R011", text: "There are three things I want to go over before the call.", style: "Reassuring" },
  { id: "R012", text: "Take your time. I can stay with you while we figure this out.", style: "Reassuring" },
  { id: "R013", text: "I think we can make that work if we start early tomorrow.", style: "Urgent" },
  { id: "R014", text: "There are three things I want to go over before the call.", style: "Urgent" },
  { id: "R015", text: "Please pause the job and save a copy of the log right now.", style: "Urgent" },
  { id: "R016", text: "I think we can make that work if we start early tomorrow.", style: "Disappointed" },
  { id: "R017", text: "There are three things I want to go over before the call.", style: "Disappointed" },
  { id: "R018", text: "I really thought we'd get to finish it together.", style: "Disappointed" },
  { id: "R019", text: "I think we can make that work if we start early tomorrow.", style: "Annoyed" },
  { id: "R020", text: "There are three things I want to go over before the call.", style: "Annoyed" },
  { id: "R021", text: "This is the third time I've had to ask for the same file.", style: "Annoyed" },
  { id: "R022", text: "I think we can make that work if we start early tomorrow.", style: "Quiet and confidential" },
  { id: "R023", text: "There are three things I want to go over before the call.", style: "Quiet and confidential" },
  { id: "R024", text: "Come a little closer. I want to tell you one more thing.", style: "Quiet and confidential" },
];

export const expressionPrompts: Prompt[] = [
  {
    id: "Z001", text: "Ahh, that's where I left it.", style: "Reflective",
    direction: "Stretch the first sound gently, then say the rest as if you just remembered.",
  },
  {
    id: "Z002", text: "Bam! The lights came right back on.", style: "Upbeat",
    direction: "Give “Bam” a quick, crisp start at a comfortable volume. Keep the whole line in one take.",
  },
  {
    id: "Z003", text: "Wow! You made that yourself?", style: "Surprised",
    direction: "Give “Wow” a quick lift and let your voice rise again on the question.",
  },
  {
    id: "Z004", text: "Whoa, I didn't see that coming.", style: "Surprised",
    direction: "Let “Whoa” rise and settle, then return to your usual speaking pace.",
  },
  {
    id: "Z005", text: "Wowwwww, look at the sky tonight.", style: "Amused",
    direction: "Draw out the vowel in “Wowwwww” for about a second, then carry straight into the sentence.",
  },
  {
    id: "Z006", text: "Yep! That's the one I meant.", style: "Upbeat",
    direction: "Give the first word a clean, quick finish. Keep the rest conversational.",
  },
  {
    id: "Z007", text: "Phew, I thought we'd missed it.", style: "Reassuring",
    direction: "Let the relief come through in the first word, then ease into the rest of the line.",
  },
  {
    id: "Z008", text: "", style: "Expressive",
    cue: "Write an expression you use and the words you’ll say after it.",
    direction: "Read exactly what you entered. Add a few words after a short expression so it records in context.",
  },
];

export const trainingPrompts: Prompt[] = [
  { id: "N001", text: "Could you leave the blue folder on my desk when you get back?", style: "Neutral" },
  { id: "N002", text: "I left the window open a crack so the room wouldn't get too warm.", style: "Neutral" },
  { id: "N003", text: "We can settle the date after everyone has had a chance to reply.", style: "Neutral" },
  { id: "N004", text: "If you grab a cart, I'll meet you by the front door.", style: "Neutral" },
  { id: "N005", text: "It looked like rain, so I brought an extra jacket.", style: "Neutral" },
  { id: "N006", text: "I could pick it up this evening or have it dropped off tomorrow.", style: "Neutral" },
  { id: "N007", text: "Did you say the meeting starts after lunch?", style: "Neutral" },
  { id: "N008", text: "Where did you put the little brass key?", style: "Neutral" },
  { id: "N009", text: "Are we taking the train, or would you rather drive?", style: "Neutral" },
  { id: "N010", text: "You already sent the updated copy, right?", style: "Neutral" },
  { id: "N011", text: "First we'll check the draft, then we'll look at the figures.", style: "Neutral" },
  { id: "N012", text: "I called twice, left a message and kept walking.", style: "Neutral" },
  { id: "N013", text: "The shelf can hold the books, the lamp and the small clock.", style: "Neutral" },
  { id: "N014", text: "The room was empty, apart from one chair near the door.", style: "Neutral" },
  { id: "N015", text: "If the first call runs long, we'll move the second one to Friday.", style: "Neutral" },
  { id: "N016", text: "I'd planned to stay an extra day, but my ride leaves at dawn.", style: "Neutral" },
  { id: "N017", text: "From the porch we could see a narrow path winding down to the creek.", style: "Neutral" },
  { id: "N018", text: "The elevator hummed once, then rose past the third floor.", style: "Neutral" },
  { id: "N019", text: "When the kettle started to whistle, Mara took a mug from the cupboard.", style: "Neutral" },
  { id: "N020", text: "Someone had drawn a tiny boat in the dust on the back window.", style: "Neutral" },
  { id: "N021", text: "The coffee cooled while we waited for the last guest.", style: "Neutral" },
  { id: "N022", text: "I heard the gate click, and then the dog came running.", style: "Neutral" },
  { id: "N023", text: "The bell rang just as the sun came out from behind a cloud.", style: "Neutral" },
  { id: "N024", text: "A small crowd had gathered outside the bakery by the time we arrived.", style: "Neutral" },
  { id: "N025", text: "All I need is a minute to look over the details.", style: "Neutral" },
  { id: "N026", text: "I wasn't sure what you'd heard, so I called to tell you myself.", style: "Neutral" },
  { id: "N027", text: "I'd put the spare batteries in the drawer next to the scissors.", style: "Neutral" },
  { id: "N028", text: "Can you keep the door open while I carry this upstairs?", style: "Neutral" },
  { id: "N029", text: "Let's leave it here for now and decide what to do tomorrow.", style: "Neutral" },
  { id: "N030", text: "The big table is free if you want to sit by the window.", style: "Neutral" },
  { id: "N031", text: "If you can stay a little longer, I'll show you what the old camera can do.", style: "Neutral" },
  { id: "N032", text: "She said, \"I'll be right back,\" and stepped outside.", style: "Neutral" },
  { id: "N033", text: "Could I get a glass of water? Room temperature is fine.", style: "Neutral" },
  { id: "N034", text: "I know we talked about this, but I can't remember what we decided.", style: "Neutral" },
  { id: "N035", text: "That sounds about right. I'll take another look in the morning.", style: "Neutral" },
  { id: "N036", text: "Which one would you pick if the prices were the same?", style: "Neutral" },
  { id: "N037", text: "We were halfway home when the radio stopped working.", style: "Neutral" },
  { id: "N038", text: "The line moved slowly at first, then everyone went in at once.", style: "Neutral" },
  { id: "N039", text: "They'd moved the bench under a tree, where it stays cool all afternoon.", style: "Neutral" },
  { id: "N040", text: "I counted the chairs and realized we had room for two more.", style: "Neutral" },
  { id: "N041", text: "Those three brothers threaded a thin cord through the cloth.", style: "Neutral" },
  { id: "N042", text: "The beige jacket is usually in the garage beside the red toolbox.", style: "Neutral" },
  { id: "N043", text: "We watched a bright jet touch down and heard the crowd cheer.", style: "Neutral" },
  { id: "N044", text: "The young singer brought the wrong song to rehearsal.", style: "Neutral" },
  { id: "N045", text: "Joy found a small coin in her coat on a rainy afternoon.", style: "Neutral" },
  { id: "N046", text: "Could you put the full bookcase by the new pool table?", style: "Neutral" },
  { id: "N047", text: "Will you fill this cup while I peel the last peach?", style: "Neutral" },
  { id: "N048", text: "The nurse heard a small bird chirp near the garden gate.", style: "Neutral" },
  { id: "N049", text: "The next train stops at Sixth Street before it crosses the bridge.", style: "Neutral" },
  { id: "N050", text: "A brown mouse hid under the couch while the old hound slept.", style: "Neutral" },
  { id: "N051", text: "Will the white van fit by the wide front gate?", style: "Neutral" },
  { id: "N052", text: "Rick rolled the rug while Lynn folded the light green sheet.", style: "Neutral" },
  { id: "N053", text: "A few fresh plums fell from the branch into the damp grass.", style: "Neutral" },
  { id: "N054", text: "Please pass the blue bowl and the black pepper.", style: "Neutral" },
  { id: "N055", text: "I kept a spare crisp shirt in the trunk for the trip.", style: "Neutral" },
  { id: "N056", text: "The tall clock ticked twice before the doors closed.", style: "Neutral" },
  { id: "N057", text: "The judge asked the young chef to share the recipe.", style: "Neutral" },
  { id: "N058", text: "The rusty hinge squeaked when I pushed the heavy lid shut.", style: "Neutral" },
  { id: "N059", text: "Four brave swimmers reached the shore before the storm.", style: "Neutral" },
  { id: "N060", text: "Fifteen desks fit in the room if we leave space near the steps.", style: "Neutral" },
  { id: "N061", text: "Leave the red pen near the map and set the green pin to one side.", style: "Neutral" },
  { id: "N062", text: "The sheep crossed the narrow track just ahead of the shipyard.", style: "Neutral" },
  { id: "N063", text: "Dad caught the ball before it landed on the dusty cot.", style: "Neutral" },
  { id: "N064", text: "The old road curves past a rose garden and an oak grove.", style: "Neutral" },
  { id: "N065", text: "They sold ripe pears, dried dates and a jar of dark grape jam.", style: "Neutral" },
  { id: "N066", text: "He thought the soft scarf would keep his throat warm.", style: "Neutral" },
  { id: "N067", text: "Move the little metal ladder a foot closer to the wall.", style: "Neutral" },
  { id: "N068", text: "A strong wind bent the branches as I tried to wind the clock.", style: "Neutral" },
  { id: "N069", text: "I read the memo yesterday, and I'll read the reply later.", style: "Neutral" },
  { id: "N070", text: "We can record the vocals after we choose a record to play.", style: "Neutral" },
  { id: "N071", text: "The lead singer carried a heavy lead weight for the stage curtain.", style: "Neutral" },
  { id: "N072", text: "I refuse to leave the refuse on the sidewalk overnight.", style: "Neutral" },
  { id: "P001", text: "The train leaves at seven oh five P M.", style: "Neutral" },
  { id: "P002", text: "Our balance came to one thousand two hundred five dollars and eight cents.", style: "Neutral" },
  { id: "P003", text: "The meter reads zero point zero five milligrams.", style: "Neutral" },
  { id: "P004", text: "The temperature fell to minus four degrees Celsius.", style: "Neutral" },
  { id: "P005", text: "The tank is sixty-three point two percent full.", style: "Neutral" },
  { id: "P006", text: "I installed version two point one point zero R C three.", style: "Neutral" },
  { id: "P007", text: "The drawing calls for three and a half inches of clearance.", style: "Neutral" },
  { id: "P008", text: "We'll meet on September eighth, twenty twenty-six.", style: "Neutral" },
  { id: "P009", text: "Space is limited to one hundred twenty-eight gigabytes.", style: "Neutral" },
  { id: "P010", text: "Write down code B seven Q nine before you close the page.", style: "Neutral" },
  { id: "P011", text: "Meet me at one twenty-four West Elm Avenue, unit three B.", style: "Neutral" },
  { id: "P012", text: "The S Q L query scans about a million rows before it times out.", style: "Neutral" },
  { id: "P013", text: "The G P U is idle, but the C P U is still busy.", style: "Neutral" },
  { id: "P014", text: "The Kubernetes dashboard shows one pod waiting to start.", style: "Neutral" },
  { id: "P015", text: "My kubeconfig uses a different context for the staging cluster.", style: "Neutral" },
  { id: "P016", text: "I think we left the gnocchi and the Worcestershire sauce at the store.", style: "Neutral" },
  { id: "P017", text: "Saoirse found a quiet table at the café near the station.", style: "Neutral" },
  { id: "P018", text: "Niamh and Siobhán picked up the tickets on their way home.", style: "Neutral" },
  { id: "P019", text: "I'll take the receipt to Nguyen after the afternoon session.", style: "Neutral" },
  { id: "P020", text: "The brochure mentions a quay and a small museum in Reykjavík.", style: "Neutral" },
  { id: "P021", text: "", style: "Neutral", cue: "Add a real name you say often, in a sentence you would use. Write that sentence before recording." },
  { id: "P022", text: "", style: "Neutral", cue: "Add a local street or place you pronounce differently from how it is spelled." },
  { id: "P023", text: "", style: "Neutral", cue: "Add an acronym or tool name you use at work and say it your usual way." },
  { id: "P024", text: "", style: "Neutral", cue: "Add a project name or invented word with a pronunciation you want to preserve." },
  { id: "E001", text: "We finished early, and there's still time to take a walk!", style: "Upbeat" },
  { id: "E002", text: "Oh, that's great news. Let me call and tell her.", style: "Upbeat" },
  { id: "E003", text: "I found the tickets! They were in my other jacket.", style: "Upbeat" },
  { id: "E004", text: "Yes, that's the one. I was hoping you'd pick it.", style: "Upbeat" },
  { id: "E005", text: "Hang on, they sent the reply already?", style: "Surprised" },
  { id: "E006", text: "I didn't know you could play the whole song from memory.", style: "Surprised" },
  { id: "E007", text: "Wait, is that the same dog we saw yesterday?", style: "Surprised" },
  { id: "E008", text: "You're here! I thought your train was coming in tonight.", style: "Surprised" },
  { id: "E009", text: "You've got time. We can take it one step at a time.", style: "Reassuring" },
  { id: "E010", text: "I know it's a lot to sort through. Let's start with the first page.", style: "Reassuring" },
  { id: "E011", text: "It's all right if you need a minute. I'll wait here.", style: "Reassuring" },
  { id: "E012", text: "We can leave the rest until tomorrow. You've done plenty today.", style: "Reassuring" },
  { id: "E013", text: "Call me as soon as the timer goes off.", style: "Urgent" },
  { id: "E014", text: "Grab the charger and meet me by the side door.", style: "Urgent" },
  { id: "E015", text: "Please send the updated address before we lose the signal.", style: "Urgent" },
  { id: "E016", text: "Close the window quickly. It's starting to rain.", style: "Urgent" },
  { id: "E017", text: "I wish we'd had a chance to say goodbye before they left.", style: "Disappointed" },
  { id: "E018", text: "Ah, that's a shame. I was really looking forward to it.", style: "Disappointed" },
  { id: "E019", text: "We were so close to getting it done before dinner.", style: "Disappointed" },
  { id: "E020", text: "I guess I'll put the tickets back in the drawer.", style: "Disappointed" },
  { id: "E021", text: "I already moved it twice. Can we please leave it where it is?", style: "Annoyed" },
  { id: "E022", text: "I asked for the small box, and they sent the big one again.", style: "Annoyed" },
  { id: "E023", text: "The same warning came back as soon as I opened the app.", style: "Annoyed" },
  { id: "E024", text: "Could you let me finish the sentence this time?", style: "Annoyed" },
  { id: "E025", text: "Everyone's asleep upstairs, so let's talk in the kitchen.", style: "Quiet and confidential" },
  { id: "E026", text: "I saved you the last piece. It's behind the milk.", style: "Quiet and confidential" },
  { id: "E027", text: "I think there's one more envelope tucked under the tray.", style: "Quiet and confidential" },
  { id: "E028", text: "Before you go, could you take a quick look at this?", style: "Quiet and confidential" },
  { id: "E029", text: "I still think about how quiet the street was after the snow.", style: "Reflective" },
  { id: "E030", text: "Well, that explains why the dog was staring at the cupboard.", style: "Amused" },
  { id: "E031", text: "I almost said yes right away, but I wanted to think it through.", style: "Reflective" },
  { id: "E032", text: "If we ever try that again, remind me to bring a bigger umbrella.", style: "Amused" },
  {
    id: "X001", text: "Ahh, now I know where we took that wrong turn.", style: "Reflective",
    direction: "Let the first sound stretch a little, as if you've just figured it out.",
  },
  {
    id: "X002", text: "Wow! I didn't think we'd finish that today.", style: "Surprised",
    direction: "React with genuine surprise, then settle into your usual speaking voice.",
  },
  {
    id: "X003", text: "You put it in the fridge? I was looking everywhere.", style: "Amused",
    direction: "Let out a short, natural laugh and go straight into the words without a long pause.",
  },
  {
    id: "X004", text: "Ugh, I just put those keys down a minute ago.", style: "Annoyed",
    direction: "Let the frustration come through on the first word, then speak at your usual volume.",
  },
  {
    id: "X005", text: "Yes! We finally got it working.", style: "Upbeat",
    direction: "Give the first word a lift, like you're sharing good news with someone in the room.",
  },
  {
    id: "X006", text: "Hmm, I'm not sure that's the address she gave us.", style: "Reflective",
    direction: "Hum briefly as if checking your memory, then say the rest with a little uncertainty.",
  },
  {
    id: "X007", text: "Oh no. I just sent it to the wrong address.", style: "Disappointed",
    direction: "Let your pitch fall as you realize what happened.",
  },
  {
    id: "X008", text: "Phew, we made it with a minute to spare.", style: "Reassuring",
    direction: "Let out the first word with relief, then say the rest like you're reassuring a friend.",
  },
];

export const professionalPrompts: Prompt[] = [
  { id: "A001", text: "We've been waiting to share this, and today is finally the day!", style: "Excited", direction: "Build anticipation, then brighten on the last word." },
  { id: "A002", text: "Oh, this is the part I love. Watch what happens next!", style: "Excited", direction: "Read with a smile and put extra energy into the invitation." },
  { id: "A003", text: "You can start with a blank page and have something real in minutes!", style: "Excited", direction: "Lift the important words, keep the endings clear, and let the pitch come down." },
  { id: "A004", text: "There is a simpler way to bring all those pieces together.", style: "Confident", direction: "Keep the opening steady and clearly stress 'simpler' and 'together'." },
  { id: "A005", text: "Everything you need is ready the moment you open your workspace.", style: "Confident", direction: "Speak with an assured, grounded delivery and a decisive finish." },
  { id: "A006", text: "We started with a question, and built the answer from the ground up.", style: "Confident", direction: "Give the two halves their own emphasis and keep your breath moving." },
  { id: "A007", text: "What if the most difficult part could actually be the easiest?", style: "Curious", direction: "Open with a gentle rise. Let the question develop as if discovering the idea." },
  { id: "A008", text: "Have you ever wondered what happens between those two steps?", style: "Curious", direction: "Invite someone in rather than interrogating them. Lift on the question." },
  { id: "A009", text: "Now here's the interesting question. Where do we go from here?", style: "Curious", direction: "Signal a new idea with a pitch reset, then ask the question naturally." },
  { id: "A010", text: "We did it! Every single piece finally fits together.", style: "Celebratory", direction: "Let your genuine happiness lift the first phrase, then carry it through the ending." },
  { id: "A011", text: "Look at that! Six months of work, and we can finally show the result.", style: "Celebratory", direction: "Use a quick, bright opening and a proud finish. Keep your volume comfortable." },
  { id: "A012", text: "Today belongs to everyone who helped make this happen. Thank you!", style: "Celebratory", direction: "Make the thanks warm and personal, with energy still in the last words." },
  { id: "A013", text: "Imagine what you could build if the tools worked the way you think.", style: "Inspired", direction: "Start warmly and gradually widen the pitch range as the idea develops." },
  { id: "A014", text: "Every small step brings us a little closer to the world we want.", style: "Inspired", direction: "Give the thought a hopeful, forward-moving rhythm and a warm ending." },
  { id: "A015", text: "Your best idea might be the one you haven't tried yet.", style: "Inspired", direction: "Speak intimately at first, then add energy to the invitation near the end." },
  { id: "A016", text: "Before I show you the result, let me tell you what changed.", style: "Anticipation", direction: "Use a brief pause after 'result' and save some energy for the next thought." },
  { id: "A017", text: "Keep your eyes on the little blue light right beside the dial.", style: "Anticipation", direction: "Slow the beginning slightly and make the last few words feel important." },
  { id: "A018", text: "We've saved the biggest surprise for the very end of this story.", style: "Anticipation", direction: "Keep the pace patient and add a small lift on 'biggest surprise'." },
];

const quickPromptIds = new Set([
  "N001", "N007", "N016", "N041", "N043", "N048", "N052", "N063", "N068",
  "P001", "P002", "P012", "P017",
  "E001", "E010", "E014", "E018", "E025",
  "X001", "X002", "X003", "X004",
]);

const balancedPromptIds = new Set([
  "N035", "N045", "N046", "N049", "N051", "N055", "N058", "N061", "N066",
  "P014", "P016", "P019",
  "E003", "E005", "E008", "E012", "E016", "E020", "E022", "E027", "E029", "E032",
  "X005", "X006", "X007", "X008",
]);

export function promptsForLevel(level: RecordingLevel): Prompt[] {
  if (level === "professional") return [...trainingPrompts, ...professionalPrompts];
  if (level === "quality") return [...trainingPrompts];
  return trainingPrompts.filter(({ id }) => quickPromptIds.has(id) || (
    level === "balanced" && (
      (id >= "N001" && id <= "N024") ||
      (id >= "P001" && id <= "P012") ||
      balancedPromptIds.has(id)
    )
  ));
}

const sentenceEvaluationPrompts: Prompt[] = [
  { id: "T001", text: "I'm going to make tea. Would you like a cup while we wait?", style: "Neutral" },
  { id: "T002", text: "I'll bring the spare cable, the little tripod and a roll of tape.", style: "Neutral" },
  { id: "T003", text: "There was just enough light to see the last step down to the dock.", style: "Neutral" },
  { id: "T004", text: "Could it wait until Tuesday, or do you need it this weekend?", style: "Neutral" },
  { id: "T005", text: "I thought you'd take the shorter route, but this one has a better view.", style: "Neutral" },
  { id: "T006", text: "The envelope was almost empty. There was a note folded inside.", style: "Neutral" },
  { id: "T007", text: "That worked! Now we can finally start the next part.", style: "Upbeat" },
  { id: "T008", text: "We have enough time to do this carefully. Start with what you know.", style: "Reassuring" },
  { id: "T009", text: "Please call me before the doors close.", style: "Urgent" },
  { id: "T010", text: "I set an extra place because I thought you'd make it.", style: "Disappointed" },
  { id: "T011", text: "Oh! Did they mail that all the way from Oslo?", style: "Surprised" },
  { id: "T012", text: "I've checked the same settings every morning this week.", style: "Annoyed" },
  { id: "T013", text: "There's another copy in the bottom drawer.", style: "Quiet and confidential" },
  { id: "T014", text: "You actually found a way to make it fit.", style: "Neutral or amused" },
  { id: "T015", text: "My slot starts at 8:09 a.m. (eight oh nine A M)", style: "Neutral" },
  { id: "T016", text: "The total after tax was $2,014.07. (two thousand fourteen dollars and seven cents)", style: "Neutral" },
  { id: "T017", text: "I saved the draft under v3.0.2-rc1. (version three point zero point two R C one)", style: "Neutral" },
  { id: "T018", text: "The cut should be 0.125 in. deep. (zero point one two five inches)", style: "Neutral" },
  { id: "T019", text: "The battery dropped to 0.4%. (zero point four percent)", style: "Neutral" },
  { id: "T020", text: "We asked them to read the minutes they had read before. (infinitive, then past participle)", style: "Neutral" },
  { id: "T021", text: "I can present the present after the last guest arrives. (verb, then noun)", style: "Neutral" },
  { id: "T022", text: "We'll take the canoe past the quay before we head to the inn.", style: "Neutral" },
  { id: "T023", text: "", style: "Neutral", cue: "Write an unseen sentence with a local name or made-up word and record your intended pronunciation." },
  { id: "T024", text: "", style: "Neutral", cue: "Write an unseen sentence that combines a code, a number and a technical term you use." },
];

export const longFormPrompts: Prompt[] = [
  {
    id: "L001", style: "Storytelling", coverage: "Suspense",
    text: "The rain had stopped, but every leaf was still dripping when I heard three taps on the back door. I waited. The taps came again, closer together this time, and then a small voice asked if the library was still open.",
    direction: "Leave a beat after “I waited.” Let the final question break the tension.",
  },
  {
    id: "L002", style: "Explainer", coverage: "Step-by-step instructions",
    text: "Start by laying the narrow strip flat against the edge of the table. When both marks line up, fold the strip once and press the crease with your thumb. Check the corners before you cut. If they match, the rest should fit.",
    direction: "Speak as if showing someone the steps in person. Give each instruction time to land.",
  },
  {
    id: "L003", style: "Conversation", coverage: "Questions and replies",
    text: "Did you ever take the night train to Brighton? I thought it would be quiet, but the man across from me unpacked a whole birthday cake. He offered me a slice. What was I supposed to say? Of course I said yes.",
    direction: "Ask the first question naturally and let a smile come through in the reply.",
  },
  {
    id: "L004", style: "Storytelling", coverage: "Long sentence",
    text: "By the time the last blue boat had slipped under the bridge and the lights on the far side of the river began to blink, the people waiting by the gate had stopped checking their watches and started telling stories about the town they had grown up in.",
    direction: "Keep the sentence moving. Take a light breath at the comma if you need one.",
  },
  {
    id: "L005", style: "Explainer", coverage: "Numbers and units",
    text: "Your parcel weighs two point seven kilograms, so the first label is too small for this shipment. Use the one marked zone twelve and leave five millimetres of space around the barcode. The scanner needs that white border to find the code on the first pass.",
    direction: "Say the measurements clearly at your usual pace. Stress the word “white” at the end.",
  },
  {
    id: "L006", style: "Conversation", coverage: "Correction and emphasis",
    text: "I know I said Friday, but I meant next Friday, the one after the school concert. Can we move the reservation? If they only have the early table, that's fine with me. I'd rather eat early than spend another week trying to agree.",
    direction: "Give “next Friday” a small lift, then settle back into your everyday voice.",
  },
  {
    id: "L007", style: "Storytelling", coverage: "Quiet delivery",
    text: "When Mina opened the tin, she found a key, a dried orange peel and a photograph curled at the edges. She could just make out the face in the picture. It was her father, sitting at the piano long before she was born.",
    direction: "Speak quietly while staying fully voiced. Pause briefly before the last sentence.",
  },
  {
    id: "L008", style: "Explainer", coverage: "Contrast and emphasis",
    text: "A backup is a separate copy you can go back to. A shared folder works differently. When you change a file there, everyone sees the new version, even if the change was a mistake. For anything you need to keep, make a backup too.",
    direction: "Make the contrast between the first two sentences clear with a small change in emphasis.",
  },
  {
    id: "L009", style: "Conversation", coverage: "Interrupted thought",
    text: "I was going to bring the big umbrella, actually, hang on. Is that blue one yours? I thought it belonged to the neighbors. Take it with you. I can make it home before the rain.",
    direction: "Let the first thought trail off, then give the question a fresh start.",
  },
  {
    id: "L010", style: "Storytelling", coverage: "Reassurance and dialogue",
    text: "The boy held the cracked cup with both hands. His aunt pulled out the chair beside her and said, “Sit here a minute. There’s room.” He set the cup on the table. For the first time that afternoon he looked up and smiled.",
    direction: "Soften the aunt's words without changing your voice. Leave a gentle pause after “There’s room.”",
  },
  {
    id: "L011", style: "Explainer", coverage: "Long sentence",
    text: "If the battery keeps losing power after you turn off the display and disconnect everything plugged into the back, make a note of how long it takes to run down so the repair team can compare that number with a fully charged unit.",
    direction: "Let the first clause set up the instruction. Keep the ending steady without rushing.",
  },
  {
    id: "L012", style: "Conversation", coverage: "Excitement and relief",
    text: "Wow, you found the original! I thought we were going to have to draw it all over again from that blurry photo. Wait, does it still have the little star in the corner? Oh, good. I remember that part.",
    direction: "Let “Wow” lift quickly. Leave a beat before the relief in “Oh, good.”",
  },
  {
    id: "L013", style: "Storytelling", coverage: "Names and places",
    text: "We met at the bakery on the corner, where Imani was already wrapping the last warm loaf for her trip. She had planned to go straight to Rouen, but when her cousin Léa called from Lyon, she changed her ticket on the spot.",
    direction: "Use your natural pronunciations. Let the change of plan arrive as part of the story.",
  },
  {
    id: "L014", style: "Explainer", coverage: "Parenthetical aside",
    text: "When you plant the seedlings, leave a hand's width between the stems. That spare space, even if it looks wasteful now, gives the leaves room to spread. If the soil is dry the next morning, water the roots and leave the leaves alone.",
    direction: "Make the aside a little lighter, then return to your instructional pace.",
  },
  {
    id: "L015", style: "Conversation", coverage: "Hesitation and restart",
    text: "Could we leave the radio off for a while? The interview went well, I think, but I'm still replaying the last question in my head. Give me a second. Right. Could you tell me what you heard when I got to the ending?",
    direction: "Pause after “Give me a second.” Then ask the last question as if you're ready to listen.",
  },
  {
    id: "L016", style: "Storytelling", coverage: "Pace and lists",
    text: "In the bottom drawer we found string, spare hinges, a marble the color of honey and a stack of letters tied with green thread. We took the letters upstairs. The youngest of us brought the marble too, although nobody noticed until much later.",
    direction: "Give the list room, then change pace slightly when you move the story upstairs.",
  },
  {
    id: "L017", style: "Explainer", coverage: "Abbreviations and times",
    text: "The evening train leaves at six forty-five p.m. from platform B, right past the ticket machines. If your GPS takes you to the north lot, walk around the building instead of crossing the tracks. The south entrance stays open until the last train.",
    direction: "Read the letters individually. Make the time easy to catch on a first listen.",
  },
  {
    id: "L018", style: "Conversation", coverage: "Long sentence",
    text: "I would have called when I got to the station, but the announcement said our train had moved to another platform, so I grabbed both bags and ran all the way across the bridge before I realized the message was for a different train.",
    direction: "Sound like you're telling a friend what happened. Let the last clause carry the punch line.",
  },
];

export const professionalPassages: Prompt[] = [
  {
    id: "B001", style: "Neutral", coverage: "Everyday detail",
    text: "I left the house just before eight and walked down to the corner shop. The owner had already put the fresh bread in the window. I bought two rolls, picked up the newspaper and took the longer path through the park.",
    direction: "Speak as if explaining your morning to a friend, with a relaxed falling finish.",
  },
  {
    id: "B002", style: "Neutral", coverage: "Everyday detail",
    text: "Last Thursday, I finally cleared the shelves in the spare room. Most of what I found was useful, so I put the tools in one box, old photographs in another, and the things I no longer needed by the front door.",
    direction: "Let the commas mark gentle boundaries. Keep your usual rhythm.",
  },
  {
    id: "B003", style: "Conversation", coverage: "Question and response",
    text: "Did you notice the little bird outside our window this morning? It was standing right on the edge of the flowerpot, looking inside. I wondered whether it could see us. Would you believe it stayed there until we finished breakfast?",
    direction: "Let both questions sound like actual questions. Smile gently on the last phrase.",
  },
  {
    id: "B004", style: "Conversation", coverage: "Natural hesitation",
    text: "We could take the smaller road past the farm, or maybe the bridge is open again. I'd have to check. Either way, let's leave before the shops close; I promised I'd pick up some flour for the cake.",
    direction: "Give the moment of uncertainty a brief breath, then move on naturally.",
  },
  {
    id: "B005", style: "Explainer", coverage: "Instructions",
    text: "First, open the back panel and find the small silver screw beside the handle. Loosen it carefully until the latch slides free, then close the panel again. Try the handle twice to make sure everything is sitting where it should.",
    direction: "Stress the successive actions without turning the line into a list of isolated words.",
  },
  {
    id: "B006", style: "Explainer", coverage: "Contrast",
    text: "A map can show you where each road goes, while a timetable tells you when a service leaves. You need both if you plan to change trains. Check the route before you set off, then keep an eye on the time.",
    direction: "Mark a clear contrast between the two ways of doing something.",
  },
  {
    id: "B007", style: "Storytelling", coverage: "Atmosphere",
    text: "Snow was falling over the courtyard, and the only light came from a lamp outside the old kitchen. Maya pressed her hand against the frosted glass. Just as she turned away, somebody lit another lamp in the house across the road.",
    direction: "Start with a low, easy pitch and let it lift as the scene changes.",
  },
  {
    id: "B008", style: "Storytelling", coverage: "Dialogue in context",
    text: "The boy was about to step onto the path when his sister called, \"Wait for me.\" He held the gate open until she reached him. Then they walked through the orchard together, kicking the fallen leaves out of each other's way.",
    direction: "Slightly change the intention of the quoted words while keeping your speaking voice.",
  },
  {
    id: "B009", style: "Excited", coverage: "Product reveal",
    text: "I've been looking forward to showing you this all week. See that little button at the top? With one quick press, every piece of your project is ready to explore. And here's the best part: you can change things as you go!",
    direction: "Let the excitement build from the first thought to the reveal. Keep consonant endings audible.",
  },
  {
    id: "B010", style: "Excited", coverage: "Feature payoff",
    text: "Here it is! We took something that used to need five different steps and put it right where you already work. Look at how the pieces connect when you drag them into place. You can actually see your idea coming together!",
    direction: "Use a bright lift on the first sentence, then ride the momentum through the explanation.",
  },
  {
    id: "B011", style: "Excited", coverage: "Discovery",
    text: "Oh, I have to show you what happened when we tried the new setup this morning. The old problem simply disappeared, and suddenly everything made sense. We kept finding little ways to use it. I can't wait to see what you'll do.",
    direction: "Use clear pitch peaks on the discoveries, with room to reset between thoughts.",
  },
  {
    id: "B012", style: "Excited", coverage: "Fast promo",
    text: "Think of an idea. Open a new project. Start building while the thought is still fresh. Every tool you need is right there, ready to go. And when inspiration strikes again, you can pick up exactly where you left off!",
    direction: "Let the short sentences bounce; slow just enough on the benefit to make the words distinct.",
  },
  {
    id: "B013", style: "Confident", coverage: "Product value",
    text: "Good tools have a simple job: they help people do their best work. We built this workspace around the steps you already take every day. Open a project, find your files, and get straight to the part you came here to do.",
    direction: "Keep the first phrase grounded and use decisive emphasis on the concrete benefit.",
  },
  {
    id: "B014", style: "Confident", coverage: "Measured persuasion",
    text: "You should be able to share a draft without wondering which copy everyone else has. Each person can see the same version and add a note in context. When the team meets again, the important decisions are already there to review.",
    direction: "Give the contrast clear emphasis, then finish with a firm, natural fall.",
  },
  {
    id: "B015", style: "Confident", coverage: "Direct invitation",
    text: "If you're ready to start, choose a template and make it your own. You can set the colors, organize the pages and invite the people you work with. Everything stays easy to find as your project grows from its first sketch.",
    direction: "Use an assured tone with a small lift on each actionable phrase.",
  },
  {
    id: "B016", style: "Confident", coverage: "Precise emphasis",
    text: "Every team has its own rhythm. Some people like to plan each step before getting started, while others work things out through practice. We designed the tool so you can choose the approach that makes sense for the project in front of you.",
    direction: "Make the words about choice stand out while keeping the volume consistent.",
  },
  {
    id: "B017", style: "Curious", coverage: "Rhetorical question",
    text: "What if the first version of an idea could take just a few minutes to bring to life? What would you try that you've never tried before? I started thinking about those questions when a friend showed me his rough notebook.",
    direction: "Let the first question rise and the second thought open up naturally.",
  },
  {
    id: "B018", style: "Curious", coverage: "Exploration",
    text: "Have you ever opened a box and found something you had completely forgotten? I found an old notebook yesterday with six pages of tiny drawings. The labels were faded, but there was one sketch I could still recognize from across the room.",
    direction: "Sound genuinely intrigued. Give the listener room to anticipate the explanation.",
  },
  {
    id: "B019", style: "Curious", coverage: "Thoughtful inquiry",
    text: "How do you decide when an idea is ready to share? Do you wait until every detail is perfect, or show someone the early version and see what they think? I've been experimenting with both approaches, and the results surprised me.",
    direction: "Ask the questions with different pitch endings, leaving a small space between them.",
  },
  {
    id: "B020", style: "Curious", coverage: "Unexpected mechanism",
    text: "There's a funny little gap between these two pieces even when both of them are lined up correctly. I looked at the drawing, then turned the object over to check the underside. What do you think that small notch is for?",
    direction: "Lift on the mystery and give the last question a conversational shape.",
  },
  {
    id: "B021", style: "Celebratory", coverage: "Payoff and joy",
    text: "We made it! The doors opened this morning and the first visitors are already inside. Everybody who stayed late to help us prepare gets to enjoy this moment. I want to thank everyone who carried boxes, painted signs and kept us laughing.",
    direction: "Let the first words lift spontaneously, then keep a smiling voice through the thanks.",
  },
  {
    id: "B022", style: "Celebratory", coverage: "Team milestone",
    text: "Six weeks ago we had a rough drawing on a piece of paper. Today, the finished thing is sitting right here beside us. Every little experiment taught us something useful, and look how far we came! I hope you're as proud as I am.",
    direction: "Build toward the milestone with vivid emphasis and a delighted ending.",
  },
  {
    id: "B023", style: "Celebratory", coverage: "Personal pride",
    text: "I remember the first time I tried to make this work on my own. I got stuck before the second step, but eventually everything clicked. And today I watched someone else do it from start to finish. That made my entire week.",
    direction: "Let pride come through in the slow line, then pick up into the final sentence.",
  },
  {
    id: "B024", style: "Celebratory", coverage: "Community warmth",
    text: "To everyone who tried the early version, sent us notes and told us where we could improve, thank you. Your suggestions are in the finished project now. I'm so happy we got to make this together. Let's enjoy what we've achieved!",
    direction: "Make the recognition feel personal. Keep the final invitation light and energetic.",
  },
  {
    id: "B025", style: "Inspired", coverage: "Vision",
    text: "Imagine waking up with an idea that seems too big to start. Instead of spending the morning deciding where to begin, you can sketch the first piece and share it with somebody you trust. Little by little, the entire thing takes shape.",
    direction: "Start quietly and widen your pitch on the words that describe possibility.",
  },
  {
    id: "B026", style: "Inspired", coverage: "Meaningful work",
    text: "The happiest moments of my work often happen when something finally connects. A thought from one conversation meets a sketch from another, and suddenly I can see where it's going. Those moments are worth making space for, however small they may seem.",
    direction: "Speak with warmth and increasing momentum. Leave a beat after the first sentence.",
  },
  {
    id: "B027", style: "Inspired", coverage: "Encouragement",
    text: "Maybe you've been thinking about learning something new for years. You don't have to know exactly where the road will lead before taking the first step. A little curiosity and enough time to practice can open doors you never expected to find.",
    direction: "Address one person with a gentle conviction and a hopeful rise on the last thought.",
  },
  {
    id: "B028", style: "Inspired", coverage: "Closing message",
    text: "The things we build often start as ordinary moments: a question, a conversation, or a small idea we can't quite let go. Give that idea a little room and see where it takes you. There might be something wonderful waiting on the other side.",
    direction: "Let the first thought feel intimate, then gradually move toward a full, warm ending.",
  },
  {
    id: "B029", style: "Anticipation", coverage: "Teaser",
    text: "Before I open this folder, I want you to remember how much work we had to do just to get to this point. Keep that in mind as I turn to the next page, because what you'll see there changes everything that follows.",
    direction: "Begin with controlled energy. Pause briefly before the final phrase and lift its importance.",
  },
  {
    id: "B030", style: "Anticipation", coverage: "Reveal preparation",
    text: "We've spent the past few mornings trying to solve the same small problem. Each time we found an answer, another question appeared. This morning something happened that made us look at it differently. Let me show you the exact moment we noticed.",
    direction: "Build expectation without dropping into a whisper. Connect the clauses.",
  },
  {
    id: "B031", style: "Anticipation", coverage: "Attention and payoff",
    text: "Look closely at the empty space in the middle of this screen. At first, it seems as though nothing is going to happen. But when I choose the second option, the pieces start moving into place. Now watch what appears in the center.",
    direction: "Speak in a measured rhythm and reserve the biggest lift for the end.",
  },
  {
    id: "B032", style: "Anticipation", coverage: "Story hook",
    text: "When the last visitor left the exhibition, the guide led us down a narrow set of steps behind the stage. He unlocked a little door at the bottom and asked us to wait. Then the lights came on, one by one.",
    direction: "Allow a short pause before the final image while keeping the voice connected.",
  },
  {
    id: "B033", style: "Neutral", coverage: "Consonant contrasts",
    text: "I asked Jill to put the beige badge on the shelf by the small brass box. The box had a crack in the lid, but its hinge still moved smoothly. She found a strip of fresh fabric and carefully wrapped it.",
    direction: "Read the paired sounds clearly in context, at your everyday pace.",
  },
  {
    id: "B034", style: "Neutral", coverage: "Vowel contrasts",
    text: "We walked past a full pool, then stopped near the little beach to look at the bright white boats. A man stood beside a blue bench, reading a list of names. When he saw us, he put the book back in his bag.",
    direction: "Keep each word distinct without exaggerating or changing your accent.",
  },
  {
    id: "B035", style: "Neutral", coverage: "Clusters and final consonants",
    text: "The guests brought crisp bread, smoked fish and fresh pears to the picnic. Frank checked the straps on each backpack while Ruth packed the plates. By dusk, the narrow track through the woods was quiet, and we could hear the distant birds.",
    direction: "Give the endings of the words their usual shape. Keep the overall line flowing.",
  },
  {
    id: "B036", style: "Neutral", coverage: "Weak forms and linked speech",
    text: "I could have gone to the shop on my own, but I thought it might be nice to take you along. There's a little place near the station where we used to get lunch. We could stop there if we have time.",
    direction: "Read as a single natural thought, including your usual reduced unstressed syllables.",
  },
  {
    id: "B037", style: "Explainer", coverage: "Acronyms and measurements",
    text: "The device needs a U S B C cable and a power supply rated for twenty watts. Give it about ten centimetres of space above the vent. If you connect it through a hub, make sure the hub can deliver enough power.",
    direction: "Say each letter and measurement distinctly. Avoid a pause between related quantities.",
  },
  {
    id: "B038", style: "Explainer", coverage: "Dates and currency",
    text: "The booking is for Tuesday, the fourteenth of April, at ten thirty in the morning. The total is one hundred forty-nine dollars and fifty cents, including the deposit. If the date changes, contact the desk before the end of the previous day.",
    direction: "Keep numbers grouped by meaning, with a clear change of emphasis after the date.",
  },
  {
    id: "B039", style: "Explainer", coverage: "Version numbers",
    text: "The current version is four point two point one, and the old version is still available in the downloads folder. Save a copy of your configuration first. When the new version opens, check that all of your usual settings came across.",
    direction: "Use clear, natural spacing for the version, then settle into explanatory delivery.",
  },
  {
    id: "B040", style: "Explainer", coverage: "Technical vocabulary",
    text: "Latency is the time it takes a request to travel to its destination and come back. Bandwidth describes how much data can move in a given time. Both matter when you are sending a large file or talking to somebody online.",
    direction: "Keep terms like latency and bandwidth clear, as if teaching a new colleague.",
  },
  {
    id: "B041", style: "Conversation", coverage: "Contrastive stress",
    text: "I didn't mean tomorrow morning, I meant this afternoon. The meeting room is only free until four, so we need to pack up before then. Could you bring the spare charger as well? I left mine plugged in beside the kitchen window.",
    direction: "Stress 'this afternoon' rather than 'tomorrow'. Let the question sound casual.",
  },
  {
    id: "B042", style: "Conversation", coverage: "Unscripted rhythm",
    text: "I thought you were waving at me, so I waved back. Then I realized the bus was right behind my shoulder. No wonder the driver looked confused! I turned around and kept walking, hoping nobody I knew had noticed the whole thing.",
    direction: "Read the false impression with a light smile; make the correction feel spontaneous.",
  },
  {
    id: "B043", style: "Conversation", coverage: "Casual questions",
    text: "Are you going to the market before lunch, or should we meet there afterward? I've got a few things to take care of first. If the weather stays clear, we could eat outside underneath those big trees near the old fountain.",
    direction: "Use natural question intonation and give the reply a different pitch contour.",
  },
  {
    id: "B044", style: "Conversation", coverage: "Friendly disagreement",
    text: "I see why you'd choose the taller one, especially with all those books on the shelf. My concern is that it might block the light near the window. What if we moved the lamp first and tried both options before deciding?",
    direction: "Show mild disagreement through emphasis rather than volume.",
  },
  {
    id: "B045", style: "Storytelling", coverage: "Long connected phrase",
    text: "While the others stood near the doorway trying to decide whether the storm would pass before sunset, Anna slipped into the kitchen and put a fresh kettle on, because she had a feeling that nobody would be going anywhere for quite some time.",
    direction: "Keep the subordinate clause moving and let the main action resolve.",
  },
  {
    id: "B046", style: "Storytelling", coverage: "Sound and suspense",
    text: "From inside the empty room came a soft scratching sound, followed by the slow scrape of a chair against the floor. Daniel pressed his ear against the wall. For a moment there was silence, and then somebody began to hum a tune.",
    direction: "Let the descriptive phrases breathe, then narrow the pace before the conclusion.",
  },
  {
    id: "B047", style: "Storytelling", coverage: "Dialogue and tenderness",
    text: "The little girl held up the torn corner of her drawing, her eyes fixed on the blue pencil lying beside it. \"We can fix that,\" her brother said. He brought over a clean sheet of paper and sat down beside her.",
    direction: "Make the reported speech tender without adopting a different character voice.",
  },
  {
    id: "B048", style: "Storytelling", coverage: "Lists and pacing",
    text: "We packed the old camera, a pair of binoculars, some sandwiches and a flask of tea. At the last minute, Julia added a wool blanket. It turned out to be the one thing we used most during the long evening by the lake.",
    direction: "Take a tiny breath after the list, then finish the story in a clean connected phrase.",
  },
  {
    id: "B049", style: "Reassuring", coverage: "Warm guidance",
    text: "It's perfectly fine to stop for a minute if you feel things are moving too quickly. Take a breath, look over what you've already done, and choose the next step when you're ready. We have enough time to work through this together.",
    direction: "Give the listener a sense of time and space, with a fully voiced soft tone.",
  },
  {
    id: "B050", style: "Reassuring", coverage: "Empathy",
    text: "I know how frustrating it can be when something you've tried several times still doesn't work. We can sit down and look at each part of the problem. Once we find where it starts, the next step should be easier to see.",
    direction: "Let the first sentence acknowledge the feeling; then brighten slightly as you offer help.",
  },
  {
    id: "B051", style: "Reassuring", coverage: "Clear instructions",
    text: "Keep both hands on the edge of the table, and take your time as you stand up. I'll move the chair out of the way. When you're comfortable, we can walk to the doorway together. There's really no need to hurry.",
    direction: "Move steadily through the instructions and bring the pitch down on the final assurance.",
  },
  {
    id: "B052", style: "Reassuring", coverage: "Comfort",
    text: "I saved you a seat by the window, right beside the little shelf with the blue vase. You can see the whole garden from there. Sit for as long as you like, and I'll bring you something warm to drink when you're ready.",
    direction: "Read with warmth and soft emphasis on the familiar details.",
  },
  {
    id: "B053", style: "Urgent", coverage: "Clear direction",
    text: "Please check the side entrance before the truck arrives. If the red light is still flashing, step back and call the office from a safe place. We need to know which gate is open before the driver turns into the yard.",
    direction: "Quickly convey importance, but keep every consonant and action intelligible.",
  },
  {
    id: "B054", style: "Urgent", coverage: "Deadline",
    text: "The final file needs to reach the print shop by quarter past three. Check the job number at the top of the document, attach the correct image and send it through as soon as you can. Let me know when it arrives.",
    direction: "Use a brisk yet controlled pace, stressing the exact deadline and action.",
  },
  {
    id: "B055", style: "Urgent", coverage: "Attention shift",
    text: "Hold on a second! There's a glass on the very edge of that shelf. Take the heavy box down first so you have room to reach. Then move the glass toward the back, where it won't get knocked over when you walk past.",
    direction: "Give the short opening a firm attack, then communicate the details in one steady phrase.",
  },
  {
    id: "B056", style: "Urgent", coverage: "Focused instruction",
    text: "Before anybody leaves the room, ask them to check that their names are on the sheet beside the door. The bus is waiting in the courtyard. We need a final count before it pulls away, so please bring the sheet straight to me.",
    direction: "Make the instructions clear, with no shouting and a decisive finish.",
  },
  {
    id: "B057", style: "Reflective", coverage: "Personal memory",
    text: "When I was little, summer afternoons seemed to stretch out forever. We'd sit by the kitchen door with a bowl of strawberries and make up reasons to stay outside. I still remember how the sunlight moved across the floor as evening approached.",
    direction: "Use gentle pauses between thoughts; keep the voice resonant as the energy settles.",
  },
  {
    id: "B058", style: "Reflective", coverage: "Thought and change",
    text: "I used to think that finishing something meant I had to move straight on to the next task. Over the years, I've noticed how much I learn by looking back at a finished project. Even a short pause can make the next one better.",
    direction: "Slow slightly where you consider the change, and let the last phrase resolve softly.",
  },
  {
    id: "B059", style: "Reflective", coverage: "Uncertainty",
    text: "I can't remember exactly when we decided to change our plans, but I can picture the room where we talked about it. There was a small lamp on the table and rain outside. We stayed there until the decision finally felt right.",
    direction: "Let the first line feel thoughtful, then add clarity to the realization.",
  },
  {
    id: "B060", style: "Reflective", coverage: "Calm emphasis",
    text: "There are certain things I only notice when I slow down enough to listen. The sound of footsteps in the hallway, a kettle beginning to boil, and the wind moving around the corner of the window. Each one makes the room feel familiar.",
    direction: "Use a comfortable lower register without flattening the key words.",
  },
  {
    id: "B061", style: "Amused", coverage: "Playful reveal",
    text: "I spent ten minutes trying to figure out why my phone wasn't connecting to the speaker. Finally, I asked my neighbor for help. She took one look at the buttons and pointed at the power switch. Yes, the speaker had been off the whole time.",
    direction: "Smile into the discovery and let the punch line land with a small laugh if it feels natural.",
  },
  {
    id: "B062", style: "Amused", coverage: "Playful question",
    text: "Have you ever agreed to bake something without checking how big the recipe was? I did that last weekend. By the time I finished, there were three bowls on the table and enough dough to feed everyone on our entire street.",
    direction: "Use a light rise at the question, then a smiling delivery through the answer.",
  },
  {
    id: "B063", style: "Amused", coverage: "Contrast in story",
    text: "My dog has a very particular view of personal space. He'll happily sleep on the far end of the couch until I sit down with a book. Then, somehow, the only suitable place in the entire house is directly on top of me.",
    direction: "Keep the setup casual. Let the contrast do the work when you get to the ending.",
  },
  {
    id: "B064", style: "Amused", coverage: "Friendly teasing",
    text: "When you told me you'd packed light, I pictured a small bag over your shoulder. I certainly wasn't expecting two suitcases, a blanket, and a whole stack of books. At least we won't have trouble finding something to read! That's a relief.",
    direction: "Keep the tone affectionate and let the short last line have a little extra lift.",
  },
  {
    id: "B065", style: "Disappointed", coverage: "Restrained emotion",
    text: "I'd really been looking forward to visiting that little gallery with you this weekend. Apparently, the exhibition closed a week earlier than I thought. Perhaps we can find another one nearby, but I wish I'd checked the announcement before we planned the trip.",
    direction: "Let the pitch fall gently. Keep consonants intelligible through the quieter ending.",
  },
  {
    id: "B066", style: "Disappointed", coverage: "Expectation and repair",
    text: "We had everything ready for the show, right down to the little printed cards beside the seats. It's a shame the weather changed so suddenly. Once we know when we can use the hall again, we can send everyone the new date.",
    direction: "Reflect the disappointment briefly, then lift slightly toward the practical next step.",
  },
  {
    id: "B067", style: "Surprised", coverage: "Rapid pitch reset",
    text: "Wait, was that the same song we heard on the radio yesterday? I thought I'd imagined the tune when I started humming it this morning. Now that I've heard the words again, I can finally remember where I first heard it.",
    direction: "Give the opening question a genuine pitch change. Settle for the explanation.",
  },
  {
    id: "B068", style: "Surprised", coverage: "Discovery",
    text: "Oh, I didn't realize the little shop was still here! My grandfather used to bring us past this window every Sunday on the way home. I wonder whether they still sell those small paper bags of sweets. Let's go in and have a look.",
    direction: "Lift quickly on the discovery, return to your speaking pitch, then smile at the final line.",
  },
  {
    id: "B069", style: "Quiet and confidential", coverage: "Intimate voice",
    text: "Come over to the window for a moment. See the narrow path just beyond the garden shed? That's where I found the old stone with the little letters carved into it. I don't think anybody else in the house knows it's there.",
    direction: "Reduce volume naturally while staying fully voiced and clear.",
  },
  {
    id: "B070", style: "Quiet and confidential", coverage: "Soft phrasing",
    text: "I'll leave the spare key underneath the flowerpot beside the back step. Everybody will be asleep when you get here, so try the door before you knock. There should be a little lamp on in the hallway to help you find your way.",
    direction: "Keep the sound gentle and connected, with a small pause before the detail.",
  },
  {
    id: "B071", style: "Annoyed", coverage: "Controlled tension",
    text: "I called the office on Monday, sent the form on Tuesday and checked the details again this morning. Now they're asking for the original copy I gave them last week. I just want to understand which step we're supposed to take next.",
    direction: "Put mild frustration into stressed words without raising your voice.",
  },
  {
    id: "B072", style: "Annoyed", coverage: "Boundaries",
    text: "Could we please put the tools back in the drawer when we're finished with them? I looked for the small screwdriver for nearly half an hour yesterday. If we leave everything in the right place, the next person can actually get started.",
    direction: "Keep the first line firm, then settle into an even, understandable pace.",
  },
  {
    id: "B073", style: "Explainer", coverage: "Heteronyms",
    text: "I read the instructions yesterday, so I'll read them again with you now. We will record each change in the log and keep the finished record on the shelf. When you wind the handle, let the wind outside remind you to check the door.",
    direction: "Use your natural pronunciation of both meanings in each word pair.",
  },
  {
    id: "B074", style: "Neutral", coverage: "Names and places",
    text: "Aisha and Xavier met Joaquín at the café shortly before the afternoon train. They had planned to visit Edinburgh, but the weather forecast called for heavy rain. So they bought some food at the station and headed back toward the little house by the sea.",
    direction: "Say each unfamiliar name the way you would naturally. Keep the rest conversational.",
  },
  {
    id: "B075", style: "Explainer", coverage: "Mixed technical terms",
    text: "The A P I accepts a J S O N request with three required fields. If the network returns a timeout, wait about thirty seconds before sending the request again. Check the response code and preserve the original identifier in your notes.",
    direction: "Speak the abbreviations as letters and group the measurements naturally.",
  },
  {
    id: "B076", style: "Neutral", coverage: "Stress and compounds",
    text: "The blackbird landed on the greenhouse roof while we were setting up the green house across the garden. I was going to present the present that morning, but the morning guests arrived early. So we put the little gift away for later.",
    direction: "Read each contrast in the normal sentence rhythm. Notice where the natural stress falls.",
  },
  {
    id: "B077", style: "Excited", coverage: "Benefit and contrast",
    text: "Remember when finishing a small change meant opening three different windows and searching for the right file? Now we can do that entire sequence from one place. There it is, already updated! That means more time to actually work on the next idea.",
    direction: "Start with an everyday problem, then clearly lift into the solution and keep its finish distinct.",
  },
  {
    id: "B078", style: "Confident", coverage: "Rhythmic product explanation",
    text: "Start with a question you genuinely care about. Bring in the material you already have and arrange it in the order that helps you think. Then open up the next piece when you're ready. The whole workspace is designed around your own process.",
    direction: "Use steady authority and a measured emphasis on each step, then a final pitch fall.",
  },
  {
    id: "B079", style: "Curious", coverage: "From problem to possibility",
    text: "What would you do if an old idea suddenly became possible again? Would you finish the original version, or would you start fresh with everything you've learned since then? I think both options are interesting, and I'd love to find out what happens.",
    direction: "Give the questions different melodic endings and connect the answer as an invitation.",
  },
  {
    id: "B080", style: "Celebratory", coverage: "Strong finish",
    text: "That first rough sketch has finally turned into something we can put in people's hands. We learned from every experiment, including the ones that went nowhere. Now we're here, and all those pieces have come together. What a wonderful feeling to share!",
    direction: "Allow a wide but comfortable pitch range. Let the last sentence land with genuine pride.",
  },
  {
    id: "B081", style: "Inspired", coverage: "Promo close",
    text: "The best ideas often come when nobody is asking you to have one. On a walk, over a cup of coffee, halfway through a conversation with a friend. Give yourself the means to act on that moment. Let's see what it can become.",
    direction: "Build from gentle, conversational warmth to a clear passionate invitation.",
  },
  {
    id: "B082", style: "Anticipation", coverage: "Reveal and release",
    text: "Everything I showed you up to this moment was built using the same little set of tools. There's one more thing I want you to notice before we finish. When I press this button, watch the result. There it is, ready to share!",
    direction: "Start intimate and measured, then lift suddenly when you reach the final discovery.",
  },
  {
    id: "B083", style: "Conversation", coverage: "Shifting emotion",
    text: "I was starting to worry the delivery wouldn't make it before we left. Then the driver called from the road and asked which gate to use. Oh, there he is now! I'm glad we waited. Let's bring the boxes straight inside before the rain starts.",
    direction: "Move from uncertainty through surprise to relief, with clear words through the transitions.",
  },
  {
    id: "B084", style: "Explainer", coverage: "Long contrast and closure",
    text: "An introduction helps a listener understand what matters, an example gives them something concrete to remember, and a conclusion brings those ideas together. You can vary the pace throughout, especially when you want a detail to stand out, while keeping the central message clear.",
    direction: "Give each contrast a gentle pitch reset. Carry the pace across the full passage.",
  },
  {
    id: "B085", style: "Excited", coverage: "Promotional buildup",
    text: "One of my favorite things about showing a new idea to somebody is watching the exact moment they see what they can do with it. We've been seeing that happen all week. Now it's your turn to try it and discover the possibilities!",
    direction: "Start with a gradual rise and let the invitation be your strongest emphasis.",
  },
  {
    id: "B086", style: "Confident", coverage: "Grounded contrast",
    text: "You can make a small adjustment today and return to the same project a month from now without losing the thread of what you did. All the important details are recorded in context. Open the project, and you'll know just where to begin.",
    direction: "Use controlled emphasis with a relaxed tone. Keep the two contrasted ideas distinct.",
  },
  {
    id: "B087", style: "Inspired", coverage: "Personal invitation",
    text: "Think about somebody who gave you the encouragement you needed at just the right time. What did they say that made you feel able to try? That kind of support matters. We can all make a little more room for it in our everyday work.",
    direction: "Let the breath reset naturally after the first question; the final phrase carries warmth.",
  },
  {
    id: "B088", style: "Storytelling", coverage: "Rhythm and resolution",
    text: "The last train pulled away from the station just as we reached the top of the stairs. For a moment we stood without speaking, then Sam pointed to the sign for the night bus. We laughed, took the stairs back down and headed outside.",
    direction: "Read with a steady story rhythm and a soft, satisfied ending.",
  },
];

export function longPromptsForLevel(level: RecordingLevel): Prompt[] {
  return level === "professional" ? [...longFormPrompts, ...professionalPassages] : longFormPrompts;
}

// These passages are for listening tests. Saved takes with T IDs are excluded from training.
export const longFormEvaluationPrompts: Prompt[] = [
  {
    id: "T025", style: "Storytelling", coverage: "Suspense and pause",
    text: "At the end of the railway path, there was a bench that seemed too clean for the woods around it. A paper bag sat on the seat. I could smell warm bread, but there was nobody in sight when I turned to look.",
    direction: "Let the middle sentence settle before continuing.",
  },
  {
    id: "T026", style: "Explainer", coverage: "Numbers and names",
    text: "The walking tour leaves the visitor center at nine fifteen a.m. Follow the signs for the Alvar Bridge, then meet Soraya beside the third lamp. If you reach the ferry stop, you've walked about two hundred metres past the entrance.",
    direction: "Speak clearly and at an even pace. Record how you pronounce the names in your own voice.",
  },
  {
    id: "T027", style: "Conversation", coverage: "Questions and relief",
    text: "Wait, was it your dog that barked when the delivery arrived? I thought someone had knocked on the window. Oh, that makes more sense. I nearly went outside in my slippers, and they're the ones with the holes right through both soles.",
    direction: "Let the realization sound like a natural change in the conversation.",
  },
  {
    id: "T028", style: "Storytelling", coverage: "Long sentence",
    text: "After the auctioneer folded the list and the last customers drifted into the street, we pulled the dusty cabinet away from the wall and found a bright patch of wallpaper exactly where it had been before anyone in the room was born.",
    direction: "Leave a small breath at the comma and keep the rest of the sentence connected.",
  },
  {
    id: "T029", style: "Explainer", coverage: "Pauses and emphasis",
    text: "There are two drawers under the counter. The shallow one will open when you lift the handle, but the deeper one has a catch behind the left corner. Feel for a click. Once you hear it, the drawer should slide out without much force.",
    direction: "Leave room after “Feel for a click.” Emphasize “left” without raising your voice.",
  },
  {
    id: "T030", style: "Conversation", coverage: "Reassurance and aside",
    text: "If you want, we can practice the opening together before everyone arrives. I'd forgotten how loud that room gets, even with just a few chairs filled. Try looking at the back wall for the first line. You'll find your pace after that.",
    direction: "Speak gently and leave enough space for someone to follow the advice.",
  },
];

export const promoEvaluationPrompts: Prompt[] = [
  {
    id: "T031", style: "Excited", coverage: "Product reveal",
    text: "Ready to see something I have been waiting to share? We took the little sketch you saw last week and turned it into a working prototype. Look how the whole panel updates when I change this one value. There it is! Try it for yourself.",
    direction: "Sound genuinely eager, with a natural pitch reset between the question, explanation and payoff.",
  },
  {
    id: "T032", style: "Confident", coverage: "Benefit and emphasis",
    text: "We designed this tool for people who spend their day making decisions. The information you need is already there when you open a project. Take a look at the current version, make an adjustment and share the result. The next step is in your hands.",
    direction: "Keep the delivery assured. Make the benefit and invitation clear with separate melodic phrases.",
  },
  {
    id: "T033", style: "Curious", coverage: "Rhetorical questions",
    text: "When did you last try doing something familiar in a completely new way? What made you choose that moment to experiment? We asked those questions when we began the project, and the answers led us in a direction we had never considered before.",
    direction: "Give the two questions different natural endings, then let the answer build.",
  },
  {
    id: "T034", style: "Celebratory", coverage: "Bright payoff",
    text: "This is a wonderful moment! The first people to try our new design have already found uses we never imagined. Every early conversation helped us get here. Seeing it in somebody else's hands is exactly what we hoped for. Thank you for being part of it.",
    direction: "Use a bright, full speaking voice with room for the warmth of the last sentence.",
  },
  {
    id: "T035", style: "Inspired", coverage: "Quiet to energetic transition",
    text: "Picture an ordinary idea that you mentioned to somebody over breakfast. A few hours later you have a first version you can look at together. Imagine all the things that could come from that conversation. What would you start with if you had the chance?",
    direction: "Move from intimate storytelling into an open, energetic final question.",
  },
  {
    id: "T036", style: "Anticipation", coverage: "Teaser to reveal",
    text: "You have seen how we organized the first few steps, but there's another detail I'd like to show you. Keep an eye on the tiny marker as I change the setting. Watch the way it moves into position. And now the entire result is ready.",
    direction: "Reserve energy for the reveal. Keep the transitions and final word connected.",
  },
];

export const evaluationPassages = [...longFormEvaluationPrompts, ...promoEvaluationPrompts];
export const evaluationPrompts = [...sentenceEvaluationPrompts, ...evaluationPassages];

export const recordingPrompts = [...trainingPrompts, ...professionalPrompts, ...referencePrompts, ...expressionPrompts, ...longFormPrompts, ...professionalPassages];
