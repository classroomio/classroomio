import type { TSiteImage, TSitePageSeo } from '@cio/utils/validation/site';

import type { SitePostDetail, UpdateSitePostBody } from '../../utils/types';
import { slugifyTitle } from '../manage/manage-utils';

/**
 * The fields of the post being edited. `hasChanges` compares them with the last saved copy, so the save bar and the
 * leave guard follow what the author typed.
 */
export class SitePostDraft {
  title = $state('');
  slug = $state('');
  excerpt = $state('');
  cover = $state<TSiteImage | null>(null);
  body = $state('');
  tagIds = $state<string[]>([]);
  authorProfileId = $state<string | null>(null);
  seoTitle = $state('');
  seoDescription = $state('');
  seoNoindex = $state(false);

  private extraSeo: TSitePageSeo = {};
  private isSlugEdited = $state(false);
  private savedSnapshot = $state(this.serialize());

  hasChanges = $derived(this.serialize() !== this.savedSnapshot);
  resolvedSlug = $derived(this.slug || slugifyTitle(this.title));

  load(post: SitePostDetail) {
    this.title = post.title;
    this.slug = post.slug;
    this.excerpt = post.excerpt ?? '';
    this.cover = post.cover;
    this.body = post.body;
    this.tagIds = post.tags.map((tag) => tag.id);
    this.authorProfileId = post.authorProfileId;
    this.seoTitle = post.seo.title ?? '';
    this.seoDescription = post.seo.description ?? '';
    this.seoNoindex = post.seo.noindex ?? false;
    this.extraSeo = { ogImage: post.seo.ogImage, canonicalUrl: post.seo.canonicalUrl };
    this.isSlugEdited = true;
    this.markSaved();
  }

  setTitle(title: string) {
    this.title = title;

    if (!this.isSlugEdited) this.slug = slugifyTitle(title);
  }

  setSlug(slug: string) {
    this.slug = slug;
    this.isSlugEdited = slug !== '';
  }

  toggleTag(tagId: string) {
    this.tagIds = this.tagIds.includes(tagId) ? this.tagIds.filter((id) => id !== tagId) : [...this.tagIds, tagId];
  }

  toBody(): UpdateSitePostBody {
    return {
      title: this.title.trim(),
      slug: this.resolvedSlug,
      excerpt: this.excerpt.trim(),
      cover: this.cover,
      body: this.body,
      tagIds: this.tagIds,
      authorProfileId: this.authorProfileId,
      seo: {
        ...this.extraSeo,
        title: this.seoTitle.trim() || undefined,
        description: this.seoDescription.trim() || undefined,
        noindex: this.seoNoindex || undefined
      }
    };
  }

  markSaved() {
    this.savedSnapshot = this.serialize();
  }

  private serialize(): string {
    return JSON.stringify([
      this.title,
      this.slug,
      this.excerpt,
      this.cover,
      this.body,
      [...this.tagIds].sort(),
      this.authorProfileId,
      this.seoTitle,
      this.seoDescription,
      this.seoNoindex
    ]);
  }
}
