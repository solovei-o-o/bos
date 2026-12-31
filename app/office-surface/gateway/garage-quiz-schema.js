export const garageQuizQuestions = [
  {key:'symptom', title:'What is happening with the door?', choices:['It will not open or close','It moves unevenly','It makes a new noise','Something else']},
  {key:'access', title:'Can you use the garage right now?', choices:['A vehicle is stuck inside','The door cannot be secured','We still have access']},
  {key:'urgency', title:'When would you like service?', choices:['As soon as available','In the next few days','I can be flexible']},
];

export function normalizeGarageQuiz(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== garageQuizQuestions.length) return null;
  if (!garageQuizQuestions.every(({key,choices})=>Object.hasOwn(value,key) && choices.includes(value[key]))) return null;
  return Object.fromEntries(garageQuizQuestions.map(({key})=>[key,value[key]]));
}
