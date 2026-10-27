// The starter pack: 40 practice questions written for Prepdraw, so a new user can run a round at once. They are not
// UIL, NSDA or TFA questions and were not taken from any published list (docs/research/STARTER-PACK.md says how they
// were made). Each carries tags for its event and scope, so a preset can draw the matching half.

export const STARTER = Object.freeze({
  written: '2026-10-26',
  label: 'Practice questions written for Prepdraw, not official',
  tag: 'starter',
  topics: Object.freeze([
    { id: 'sp-01', event: 'informative', scope: 'domestic', level: 1, theme: 'economy', text: 'How has the rise of remote work changed the way American communities use their downtown business districts?' },
    { id: 'sp-02', event: 'informative', scope: 'domestic', level: 2, theme: 'technology', text: 'What is the biggest obstacle to bringing fast internet service to rural America?' },
    { id: 'sp-03', event: 'informative', scope: 'domestic', level: 1, theme: 'education', text: 'How are American public schools adapting to the spread of artificial intelligence tools in the classroom?' },
    { id: 'sp-04', event: 'informative', scope: 'domestic', level: 2, theme: 'economy', text: 'What is driving the shortage of skilled trades workers in the United States?' },
    { id: 'sp-05', event: 'informative', scope: 'domestic', level: 2, theme: 'economy', text: 'How is the American housing market changing for first time buyers?' },
    { id: 'sp-06', event: 'informative', scope: 'domestic', level: 3, theme: 'energy', text: 'What role do state governments play in deciding how the American electric grid will change over the next decade?' },
    { id: 'sp-07', event: 'informative', scope: 'domestic', level: 1, theme: 'society', text: 'How has the growth of legal sports betting changed the way Americans follow professional sports?' },
    { id: 'sp-08', event: 'informative', scope: 'domestic', level: 2, theme: 'education', text: 'Which recent changes to college admissions are having the greatest effect on American high school students?' },
    { id: 'sp-09', event: 'informative', scope: 'domestic', level: 3, theme: 'environment', text: 'How are American farmers responding to growing pressure on their water supply?' },
    { id: 'sp-10', event: 'informative', scope: 'domestic', level: 3, theme: 'society', text: 'What explains the decline in public trust in American news media?' },
    { id: 'sp-11', event: 'informative', scope: 'international', level: 2, theme: 'economy', text: 'How is the aging of its population reshaping the economy of East Asia?' },
    { id: 'sp-12', event: 'informative', scope: 'international', level: 1, theme: 'trade', text: 'Why do global food prices remain so unpredictable?' },
    { id: 'sp-13', event: 'informative', scope: 'international', level: 1, theme: 'environment', text: 'How are island nations adapting to rising sea levels?' },
    { id: 'sp-14', event: 'informative', scope: 'international', level: 2, theme: 'economy', text: 'How is Africa\'s young and fast growing population shaping its economic outlook?' },
    { id: 'sp-15', event: 'informative', scope: 'international', level: 3, theme: 'energy', text: 'What is shaping the European Union\'s effort to become independent in its energy supply?' },
    { id: 'sp-16', event: 'informative', scope: 'international', level: 3, theme: 'trade', text: 'How has the global race for critical minerals changed trade between the major economies?' },
    { id: 'sp-17', event: 'informative', scope: 'international', level: 2, theme: 'technology', text: 'How are developing countries using mobile payments to widen access to banking?' },
    { id: 'sp-18', event: 'informative', scope: 'international', level: 3, theme: 'technology', text: 'Where do international efforts to regulate artificial intelligence stand, and what is holding them back?' },
    { id: 'sp-19', event: 'informative', scope: 'international', level: 2, theme: 'society', text: 'How are changing migration patterns affecting the countries of Latin America?' },
    { id: 'sp-20', event: 'informative', scope: 'international', level: 3, theme: 'politics', text: 'How is growing cooperation among emerging economies changing the way international institutions work?' },
    { id: 'sp-21', event: 'persuasive', scope: 'domestic', level: 2, theme: 'economy', text: 'Should American states tie minimum wage increases automatically to the local cost of living?' },
    { id: 'sp-22', event: 'persuasive', scope: 'domestic', level: 1, theme: 'education', text: 'Should every American high school student be required to pass a civics exam to graduate?' },
    { id: 'sp-23', event: 'persuasive', scope: 'domestic', level: 3, theme: 'law', text: 'Should lifetime appointments for federal judges be replaced with single long fixed terms?' },
    { id: 'sp-24', event: 'persuasive', scope: 'domestic', level: 2, theme: 'energy', text: 'Should the United States make nuclear power the backbone of its clean electricity supply?' },
    { id: 'sp-25', event: 'persuasive', scope: 'domestic', level: 2, theme: 'technology', text: 'Should social media companies be required to verify the age of every user?' },
    { id: 'sp-26', event: 'persuasive', scope: 'domestic', level: 1, theme: 'education', text: 'Should American high schools start later in the morning?' },
    { id: 'sp-27', event: 'persuasive', scope: 'domestic', level: 3, theme: 'law', text: 'Should the United States set one national standard for how police departments use body cameras?' },
    { id: 'sp-28', event: 'persuasive', scope: 'domestic', level: 2, theme: 'technology', text: 'Will electric vehicles replace gasoline cars on American roads within twenty years?' },
    { id: 'sp-29', event: 'persuasive', scope: 'domestic', level: 2, theme: 'health', text: 'Should the federal government cap what older Americans pay for prescription drugs?' },
    { id: 'sp-30', event: 'persuasive', scope: 'domestic', level: 3, theme: 'politics', text: 'Should voting in American federal elections be mandatory?' },
    { id: 'sp-31', event: 'persuasive', scope: 'international', level: 2, theme: 'economy', text: 'Should wealthy nations cancel the debts of the world\'s poorest countries?' },
    { id: 'sp-32', event: 'persuasive', scope: 'international', level: 3, theme: 'trade', text: 'Is a global minimum tax on corporations the right answer to tax avoidance?' },
    { id: 'sp-33', event: 'persuasive', scope: 'international', level: 3, theme: 'politics', text: 'Should the United Nations Security Council add new permanent members?' },
    { id: 'sp-34', event: 'persuasive', scope: 'international', level: 2, theme: 'politics', text: 'Should the European Union keep widening its membership to the east?' },
    { id: 'sp-35', event: 'persuasive', scope: 'international', level: 3, theme: 'trade', text: 'Should democracies limit trade with countries that restrict a free press?' },
    { id: 'sp-36', event: 'persuasive', scope: 'international', level: 1, theme: 'energy', text: 'Should the world\'s largest economies commit to a binding date to end coal power?' },
    { id: 'sp-37', event: 'persuasive', scope: 'international', level: 3, theme: 'security', text: 'Should international law treat a major cyberattack on a nation\'s power grid as an act of war?' },
    { id: 'sp-38', event: 'persuasive', scope: 'international', level: 2, theme: 'security', text: 'Are economic sanctions an effective way to change a government\'s behavior?' },
    { id: 'sp-39', event: 'persuasive', scope: 'international', level: 3, theme: 'security', text: 'Should countries ban fully autonomous weapons by treaty?' },
    { id: 'sp-40', event: 'persuasive', scope: 'international', level: 1, theme: 'environment', text: 'Should rich nations pay poorer ones for the climate damage they help cause?' },
  ]),
});

/** Tags a starter question carries in the bank: starter, its event and its scope. */
export function starterTags(q) {
  return [STARTER.tag, q.event, q.scope];
}
