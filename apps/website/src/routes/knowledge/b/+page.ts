const title = 'Knowledge base: keep docs and courses in step (variant B) | ClassroomIO';
const description =
  'Review variant B of the ClassroomIO Knowledge Base page: a problem-led story about docs and training drifting apart.';

export const load = () => ({
  pageMetaTags: {
    title,
    description,
    robots: 'noindex',
    openGraph: { title, description },
    twitter: { title, description }
  }
});
