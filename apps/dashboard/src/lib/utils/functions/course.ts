export {
  calcCourseCost,
  calcCourseDiscount,
  isCourseFree,
  isCoursePaid,
  type CoursePaidSource
} from '@cio/utils/functions/course-cost';

const tagsToReplace: { [k: string]: string } = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;'
};

export function replaceHTMLTag(text: string) {
  return text
    .split('')
    .map((char) => tagsToReplace[char] || char)
    .join('');
}
