export type Prompt = { id: string; text: string; style: string; cue?: string; direction?: string; coverage?: string };
export type RecordingLevel = "quick" | "balanced" | "quality";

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

export const evaluationPrompts = [...sentenceEvaluationPrompts, ...longFormEvaluationPrompts];

export const recordingPrompts = [...trainingPrompts, ...referencePrompts, ...expressionPrompts, ...longFormPrompts];
