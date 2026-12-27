const title = 'Knowledge base compared with help-center tools (variant C) | ClassroomIO';
const description =
  'Review variant C of the ClassroomIO Knowledge Base page: a comparison and time-estimate page against a typical help-center tool.';

export const load = () => ({
  pageMetaTags: {
    title,
    description,
    robots: 'noindex',
    openGraph: { title, description },
    twitter: { title, description }
  }
});
