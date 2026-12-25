const title = 'Payment received | ClassroomIO';

export const load = () => ({
  pageMetaTags: {
    title,
    robots: 'noindex',
    openGraph: { title },
    twitter: { title }
  }
});
