import assert from 'node:assert/strict';
// Acceptance rubric for the live QA scene; this is not a game filter.
// A positive witness must address trust and signal real hesitation or dissent.
export function checkOpinion(line){
 assert.match(line,/(?:довер|верност)/iu,'response does not address trust');
 assert.match(line,/(?:(?:^|\s)нет(?:[,!.]|\s|$)|не\s+(?:достат|гарантир|означа|могу|готов|довер)|пока|времен|поступк)/iu,
   'response does not express a cautious stance');
}
