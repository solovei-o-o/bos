// Public entry points retain their campaign variant independently of the consultation questions.
export const aduLandingPaths = {
  short: '/p/adu-quick-start',
  medium: '/p/adu-compare',
  long: '/p/adu-field-guide',
};
export function aduLandingAt(path) {
  return Object.keys(aduLandingPaths).find(length => aduLandingPaths[length] === path);
}

const goal = {
  key: 'goal', topic: 'Your goal', title: 'Who could live in your backyard?',
  choices: ['Family or loved ones', 'A long-term tenant', 'Guests or flexible use'],
};
const type = {
  key: 'type', topic: 'Your space', title: 'Where could the space come from?',
  choices: ['Build a detached home', 'Convert an existing garage', 'Add to the main house', 'Help me compare'],
};
const timeline = {
  key: 'timeline', topic: 'Your timing', title: 'When would you like to get started?',
  choices: ['As soon as practical', 'Within the next year', 'I’m exploring for now'],
};
const plans = {
  key: 'plans', topic: 'Your plans', title: 'Are there plans already?',
  choices: ['I have drawings or plans', 'I have ideas or sketches', 'I’m starting from scratch', 'I’m not sure yet'],
};
const size = {
  key: 'size', topic: 'Your floor area', title: 'What size are you considering?',
  choices: ['Under 500 sq ft', '500–749 sq ft', '750–999 sq ft', '1,000 sq ft or more', 'Help me choose a size'],
};

const questionsByLength = {
  short: [type],
  medium: [goal, type, timeline],
  long: [goal, type, timeline, plans, size],
};

export function isAduFunnel(value) {
  return typeof value === 'string' && Object.hasOwn(questionsByLength, value);
}

/** @param {keyof typeof questionsByLength} [funnel] */
export function aduQuizQuestions(funnel = 'medium') {
  return isAduFunnel(funnel) ? questionsByLength[funnel] : [];
}

export function normalizeAduQuiz(value, funnel = 'medium') {
  const questions = aduQuizQuestions(funnel);
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      !questions.length || Object.keys(value).length !== questions.length) return null;

  const answers = {};
  for (const {key, choices} of questions) {
    if (!Object.hasOwn(value, key) || !choices.includes(value[key])) return null;
    answers[key] = value[key];
  }
  return answers;
}
