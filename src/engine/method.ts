import type { TrapKind } from './content.ts';
/** What research says about revising, and what the app does with it. Every study was read on 2026-12-27, at least its abstract. */
export interface Method { id: string; title: string; strength: 'Strong evidence' | 'Good evidence' | 'Mixed evidence' | 'Weak evidence' | 'Not supported'; found: string; app: string; you: string; studies: { name: string; url: string }[] }
const doi = (id: string) => `https://doi.org/${id}`;

/** How the exam expects a candidate to think. This is study advice written for the app, not a document of ISC2. */
export const MINDSET: { title: string; text: string }[] = [
  { title: 'Advise like a manager', text: 'Imagine a consultant who may touch nothing: you analyze, recommend and get a decision. If one option repairs a machine and another repairs the process, the process is usually right.' },
  { title: 'People first', text: 'Human life comes before money, data, systems and evidence. Always.' },
  { title: 'The business decides', text: 'Security serves the goals of the organization. The owner or senior management accepts a risk; you never accept it for them. Law, ethics and safety limit what they may accept.' },
  { title: 'Get a mandate', text: 'A policy backed by senior management, a signed scope, a written approval. Without them, a good action becomes a fault, and a rule becomes an opinion.' },
  { title: 'Understand before you act', text: 'FIRST often means assess, verify or identify. Buying, blocking and wiping come later. An active danger to people is the exception.' },
  { title: 'Know the value first', text: 'What is it worth, and who says so? Classification and impact come before the choice of a control.' },
  { title: 'Follow the process', text: 'Change control, incident plan, chain of custody. The heroic shortcut is a trap, even when it works.' },
  { title: 'Treat the cause', text: 'Prefer the answer that prevents the next incident to the one that cleans up this one.' },
  { title: 'Protection in proportion', text: 'A control must not cost more than what it protects, and people must be able to work with it. If two are enough, the cheaper one wins. Laws are not optional, though.' },
  { title: 'Expect failure', text: 'No control is perfect and no risk is zero. Ask what remains when this one fails.' },
  { title: 'Responsibility stays with you', text: 'A supplier can do the work. You remain accountable for your data.' },
  { title: 'Choose the answer that contains the others', text: 'When two options are right, look for the wider one: it often includes the narrower, or has to come before it.' },
];
/** What to do in front of a question, in order. */
export const STEPS: { title: string; text: string }[] = [
  { title: 'Read the last sentence first', text: 'It holds the word that decides: FIRST, BEST, MOST, LEAST, NOT. Then read the story.' },
  { title: 'Say it in your own words', text: 'What is missing or broken here? Leave out the names and figures that decide nothing, and add no fact that is not there.' },
  { title: 'Answer before you look', text: 'Decide what a good manager would do. Then look for it among the options.' },
  { title: 'Remove two', text: 'Easier than finding the best one. Look for the traps below.' },
  { title: 'Make the last two fight', text: 'Which one contains the other? Which one has to come before? Which one still works in a year?' },
  { title: 'Say why the three others fail', text: 'If you can\'t, you guessed, even when you are right.' },
];
export const WORDS: { word: string; text: string }[] = [
  { word: 'FIRST', text: 'All four may be needed. Which one must exist before the others can be done well?' },
  { word: 'BEST, MOST', text: 'All four may be true. Which one has the widest and longest effect?' },
  { word: 'LEAST', text: 'All four may be useful. The operational detail is often the least important.' },
  { word: 'NOT, EXCEPT', text: 'Three are true. Check each option as true or false, and keep the false one.' },
  { word: 'None of these', text: 'If the options are protocols, models or figures, the question is technical. Don\'t look for a manager in it: answer with what you know.' },
];
export const TRAPS: Record<TrapKind, { name: string; text: string }> = {
  life: { name: 'Things before people', text: 'It saves data, money or evidence while someone may be in danger.' },
  soon: { name: 'Too soon', text: 'It acts, buys or punishes before anyone has understood, assessed or decided.' },
  tech: { name: 'Too technical', text: 'It adjusts a machine, when the problem is a process, a decision or a person.' },
  part: { name: 'Only a part', text: 'It is true and useful, but another option covers it or goes further.' },
  owner: { name: 'Not theirs to decide', text: 'It gives the decision to someone who doesn\'t carry the loss. Sometimes to you.' },
  much: { name: 'Out of proportion', text: 'It costs or stops more than the risk deserves.' },
  bypass: { name: 'Around the process', text: 'It skips the approval, the law, the trace or the truth.' },
  aside: { name: 'Beside the question', text: 'It may be right elsewhere. It answers another problem than this one.' },
  idle: { name: 'Leaves the risk', text: 'It waits, hopes or repeats what has failed.' },
};

export const METHODS: Method[] = [
  {
    id: 'recall', title: 'Test yourself instead of rereading', strength: 'Strong evidence',
    found: 'After one week, people who had tested themselves remembered much more than those who had reread, although the readers felt more confident. A review of ten techniques gave its best rating to only two: practice testing and distributed practice. Highlighting and rereading were rated low.',
    app: 'Every lesson starts with questions. Key points come after.', you: 'Say your answer before you look at the options. Producing an answer helps more than recognizing it.',
    studies: [{ name: 'Dunlosky and others, 2013', url: doi('10.1177/1529100612453266') }, { name: 'Roediger and Karpicke, 2006', url: doi('10.1111/j.1467-9280.2006.01693.x') }, { name: 'Rowland, 2014', url: doi('10.1037/a0037559') }],
  },
  {
    id: 'space', title: 'Spread the work over weeks', strength: 'Strong evidence',
    found: 'With more than 1,350 people, a pause between two study sessions raised the final score, and the best pause grew with the time left before the test: about 20 to 40% of a one-week delay, 5 to 10% of a one-year delay.',
    app: 'What you know returns after 2, 6, 15, then 35 days. With an exam date, everything comes back once in the last two weeks.', you: 'Thirty minutes a day beat a long Sunday. A little forgetting before a review is a good sign.',
    studies: [{ name: 'Cepeda and others, 2008', url: doi('10.1111/j.1467-9280.2008.02209.x') }, { name: 'Latimier, Peyre and Ramus, 2021', url: doi('10.1007/s10648-020-09572-8') }],
  },
  {
    id: 'guess', title: 'Guess before you learn', strength: 'Good evidence',
    found: 'Answering a question before knowing the answer helps you learn that answer, even when the guess is wrong. The benefit stays with what was asked: it hardly reaches the rest of the lesson.',
    app: 'Each dialogue opens with a question on a central idea. The other points get their own questions later.', you: 'Commit to a guess, even a poor one, then read why.',
    studies: [{ name: 'St. Hilaire, Chan and Ahn, 2024', url: doi('10.3758/s13423-023-02353-8') }],
  },
  {
    id: 'explain', title: 'Explain it, and teach it', strength: 'Good evidence',
    found: 'Explaining the material to oneself, or teaching it after preparing to, gives a clear gain over studying alone. Teaching helps more when the other person reacts.',
    app: 'You teach each lesson back at the end, and the tutor can question your version.', you: 'Explain a control to someone outside IT. The place where you hesitate is the place to revise.',
    studies: [{ name: 'Bisra and others, 2018', url: doi('10.1007/s10648-018-9434-x') }, { name: 'Kobayashi, 2019', url: doi('10.1111/jpr.12221') }],
  },
  {
    id: 'feedback', title: 'Study your mistakes', strength: 'Good evidence',
    found: 'Tests help more when a correction follows. Its moment matters less than people think: across 51 studies of learning on a computer, showing it at once or later made no difference on average. Some studies favor a delay of a day or more. An explanation helps with new questions more than the right answer alone, and it also fixes the answers you got right without being sure.',
    app: 'Each answer is corrected at once, with the reason and the way to think. Only the mock exam waits for the end, like the real one.', you: 'Answer before you look, then read the explanation even when you are right, and say so when you guessed.',
    studies: [{ name: 'Kandemir and others, 2026', url: doi('10.1007/s10648-026-10117-8') }, { name: 'Butler and Roediger, 2008', url: doi('10.3758/MC.36.3.604') }, { name: 'Corral and others, 2021', url: doi('10.1177/1747021820977739') }, { name: 'Mullet and others, 2014', url: doi('10.1016/j.jarmac.2014.05.001') }, { name: 'Butler, Godbole and Marsh, 2013', url: doi('10.1037/a0031026') }, { name: 'Butler, Karpicke and Roediger, 2008', url: doi('10.1037/0278-7393.34.4.918') }, { name: 'Rowland, 2014', url: doi('10.1037/a0037559') }],
  },
  {
    id: 'relearn', title: 'Retry until right, then again another day', strength: 'Good evidence',
    found: 'Practicing until each answer is right, then doing it again on other days, gives lasting knowledge. The other days are what makes it last: getting it right once in one session is only the start.',
    app: 'In reviews, tests and cards, what you miss returns at the end of the session until you get it right, then the next day. The second try does not raise your level.', you: 'Do not stop at the score: finish the misses. Then come back tomorrow.',
    studies: [{ name: 'Rawson and Dunlosky, 2022', url: doi('10.1177/09637214221100484') }],
  },
  {
    id: 'listen', title: 'Listen, but answer', strength: 'Mixed evidence',
    found: 'Listening teaches about as much as reading, with a small advantage for reading at your own pace and for questions that need reasoning. In daily life the mind is more distracted, and memory suffers.',
    app: 'Eight podcasts, one for each domain. A hard question is worked through aloud, and silences let you answer before you hear why.', you: 'Use them for a walk or a commute, after the lesson. Answer aloud, then test yourself in the app.',
    studies: [{ name: 'Clinton-Lisell, 2022', url: doi('10.3102/00346543211060871') }, { name: 'Varao-Sousa and others, 2018', url: doi('10.1186/s41235-018-0137-0') }],
  },
  {
    id: 'format', title: 'Practice in the format of the exam', strength: 'Good evidence',
    found: 'In three experiments out of four, multiple-choice questions taught as well as written answers, or nearly. They teach more when the wrong options are plausible: you then recall why each one fails. Their risk is to remember a wrong option, and a correction reduces it.',
    app: 'Reviews and tests use only the formats of the exam: four options, put in order, match. Cards and dialogue questions stay outside.', you: 'Before you choose, say why the three other options are wrong. That is four questions for the price of one.',
    studies: [{ name: 'Smith and Karpicke, 2014', url: doi('10.1080/09658211.2013.831454') }, { name: 'Little and Bjork, 2014', url: doi('10.3758/s13421-014-0452-8') }, { name: 'Butler and Roediger, 2008', url: doi('10.3758/MC.36.3.604') }],
  },
  {
    id: 'draw', title: 'Draw it', strength: 'Good evidence',
    found: 'Drawing words and definitions made them easier to remember than writing or copying them. Making or studying concept maps also helps.',
    app: 'Every lesson has a schema, and the tutor can draw another.', you: 'Cover the schema and redraw it on paper, badly and from memory. Then compare.',
    studies: [{ name: 'Fernandes, Wammes and Meade, 2018', url: doi('10.1177/0963721418755385') }, { name: 'Schroeder and others, 2018', url: doi('10.1007/s10648-017-9403-9') }],
  },
  {
    id: 'mix', title: 'Mix the subjects', strength: 'Mixed evidence',
    found: 'Mixing helps you tell similar things apart, mostly with images and mathematics. For texts the average result was not clear, and for lists of words, blocks worked better.',
    app: 'You learn one lesson at a time. Reviews mix them, because the exam does.', you: 'Compare neighbors on purpose: IDS and IPS, due care and due diligence, RTO and RPO.',
    studies: [{ name: 'Brunmair and Richter, 2019', url: doi('10.1037/bul0000209') }],
  },
  {
    id: 'sleep', title: 'Sleep before and after', strength: 'Good evidence',
    found: 'A night without sleep before learning harms memory, and a night without sleep afterwards does too, though less. The authors warn that many of these studies were small.',
    app: 'New lessons stop two weeks before the exam, so that the last evenings stay light.', you: 'Never trade the last night for one more chapter.',
    studies: [{ name: 'Newbury and others, 2021', url: doi('10.1037/bul0000348') }],
  },
  {
    id: 'ai', title: 'Use AI for hints, not answers', strength: 'Good evidence',
    found: 'In a trial with nearly a thousand high school students, free access to a chatbot raised practice scores. Once it was removed, those students did 17% worse than those who never had it. A version that gave hints instead of answers removed most of the harm.',
    app: 'The tutor asks you to try first. It is absent from tests and mock exams.', you: 'Write your answer, then ask for its opinion. In that order.',
    studies: [{ name: 'Bastani and others, 2025', url: doi('10.1073/pnas.2422633122') }],
  },
  {
    id: 'plan', title: 'Decide when and where', strength: 'Mixed evidence',
    found: 'A plan such as "after coffee, at my desk, I do one lesson" helps people act. Early reviews found a clear effect; newer ones, corrected for unpublished results, find a small one. It costs one minute.',
    app: 'You can write yours on the Today screen.', you: 'Tie the session to something that you already do every day.',
    studies: [{ name: 'Gollwitzer and Sheeran, 2006', url: doi('10.1016/S0065-2601(06)38002-1') }, { name: 'Sheeran and others, 2025', url: doi('10.1080/10463283.2024.2334563') }],
  },
  {
    id: 'styles', title: 'Forget learning styles', strength: 'Not supported',
    found: 'Many people prefer images or speech. A review commissioned to check the idea found no adequate evidence that teaching in the preferred format gives better results.',
    app: 'Everyone gets words and schemas together.', you: 'Choose the format that suits the subject: a sequence for Kerberos, a table for access control models.',
    studies: [{ name: 'Pashler and others, 2008', url: doi('10.1111/j.1539-6053.2009.01038.x') }],
  },
  {
    id: 'exam', title: 'Think as an advisor', strength: 'Weak evidence',
    found: 'This one comes from trainers and candidates, not from experiments. An ISC2 authorized trainer writes that the exam asks for the thought process of an executive. Candidates report that technical people lose points by fixing the problem instead of managing the risk.',
    app: 'Lessons mark this point of view. In "Manager\'s calls" every option is reasonable, and the correction names the trap in each of the others.', you: 'Before you choose: is anyone in danger, who decides, what would a policy say? The tool comes last.',
    studies: [{ name: 'Preparing for the CISSP exam, ISC2, 2023', url: 'https://www.isc2.org/Insights/2023/07/preparing-for-the-isc2-cissp-exam' }],
  },
];

export type Place = 'today' | 'lesson' | 'schema' | 'teach' | 'review' | 'miss' | 'cards' | 'practice' | 'exam' | 'tutor' | 'mix' | 'listen' | 'calls';
/** Short advice, shown one at a time where it can be applied at once. */
export const TIPS: { place: Place; text: string; method: string }[] = [
  { place: 'today', text: 'Thirty minutes a day beat a long Sunday. The pause between sessions does part of the work.', method: 'space' },
  { place: 'today', text: 'Feeling sure is a poor guide: people who reread feel more confident and remember less.', method: 'recall' },
  { place: 'today', text: 'Tie today\'s session to a habit: after coffee, after lunch, on the train.', method: 'plan' },
  { place: 'today', text: 'Tired? Do the review and leave the new lesson for tomorrow, after a night\'s sleep.', method: 'sleep' },
  { place: 'today', text: 'Explain yesterday\'s lesson to someone outside IT. Where you hesitate, revise.', method: 'explain' },
  { place: 'lesson', text: 'Answer before you read. Even a wrong guess prepares the place where the right answer will go.', method: 'guess' },
  { place: 'lesson', text: 'Write your answer in full. Producing it helps more than recognizing it in a list.', method: 'recall' },
  { place: 'schema', text: 'Cover this schema and redraw it from memory on paper. Then compare.', method: 'draw' },
  { place: 'schema', text: 'Use words and image together. Preferring one of them does not make you learn better with it.', method: 'styles' },
  { place: 'teach', text: 'Speak to a beginner. If you need a word that they would not know, explain the word too.', method: 'explain' },
  { place: 'review', text: 'Hard to recall? Good. A review that costs an effort is worth more than an easy one.', method: 'space' },
  { place: 'review', text: 'Subjects are mixed on purpose, as in the exam. Expect to lose the thread a little.', method: 'mix' },
  { place: 'miss', text: 'Say why the wrong option was tempting. That is the trap you will meet again.', method: 'feedback' },
  { place: 'cards', text: 'Say the answer aloud before you turn the card. Turning it first is only reading.', method: 'recall' },
  { place: 'practice', text: 'A test teaches as well as it measures. Do not wait until you feel ready.', method: 'recall' },
  { place: 'practice', text: 'Right answer? Read the explanation all the same, above all if you were not sure.', method: 'feedback' },
  { place: 'listen', text: 'Answer aloud in each silence. Hearing an answer is not the same as finding it.', method: 'listen' },
  { place: 'practice', text: 'Say why the three other options are wrong before you choose.', method: 'format' },
  { place: 'exam', text: 'Is anyone in danger, who decides, what would policy say? The tool comes last.', method: 'exam' },
  { place: 'calls', text: 'Every option here is reasonable. Remove two, then ask which of the last two contains the other.', method: 'exam' },
  { place: 'calls', text: 'Right answer? Read why the three others fail. That is what you will meet again.', method: 'format' },
  { place: 'calls', text: 'Imagine a consultant who may touch nothing. What would you recommend?', method: 'exam' },
  { place: 'tutor', text: 'Give your own answer first, then ask what it thinks. Asking for the solution feels faster and teaches less.', method: 'ai' },
  { place: 'mix', text: 'Look for the one word that separates two neighbors. The exam tests that word.', method: 'mix' },
];
/** The same tip all day in one place, another one the next day. */
export const tipFor = (place: Place, day: string) => { const own = TIPS.filter((t) => t.place === place); return own[Math.floor(new Date(`${day}T12:00Z`).getTime() / 86_400_000) % own.length]!; };
