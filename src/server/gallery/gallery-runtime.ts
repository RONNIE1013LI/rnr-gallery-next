import { getDatabase } from "@/server/db/client";
import { createDrizzleGalleryRepository } from "./drizzle-gallery-repository";
import { createDesignSelectionService } from "./design-selection-service";
import { createGalleryStore } from "./gallery-store";
import { createPublicGalleryService } from "./public-gallery-service";
import { cachePublicData, PUBLIC_CACHE_TAGS } from "@/server/cache/public-cache-tags";

let runtime: ReturnType<typeof createRuntime> | undefined;

function createRuntime() {
  const repository = createDrizzleGalleryRepository(getDatabase());
  const store = createGalleryStore();
  const isPublicImageAvailable = cachePublicData(
    (storageKey: string) => store.isAvailable(storageKey),
    "gallery-configure-image-availability",
    [PUBLIC_CACHE_TAGS.gallery, PUBLIC_CACHE_TAGS.galleryMedia],
    60,
  );
  const findActiveDesign = (designId: string) => repository.findActiveDesign(designId);
  const uncachedPublicService = createPublicGalleryService({
    repository,
    imageAvailable: (storageKey) => store.isAvailable(storageKey),
  });
  const publicService = Object.freeze({
    listSitemapDesigns: cachePublicData(
      () => uncachedPublicService.listSitemapDesigns(),
      "gallery-sitemap-designs-images-v4",
      [PUBLIC_CACHE_TAGS.gallery, PUBLIC_CACHE_TAGS.sitemap],
    ),
    findByPublicSlug: cachePublicData(
      (slug: string) => uncachedPublicService.findByPublicSlug(slug),
      "gallery-public-slug-public-taxonomy-v4",
      [PUBLIC_CACHE_TAGS.gallery],
    ),
    findByIds: cachePublicData(
      (designIds: readonly string[]) => uncachedPublicService.findByIds(designIds),
      "gallery-design-ids-public-taxonomy-v4",
      [PUBLIC_CACHE_TAGS.gallery],
    ),
    list: cachePublicData(
      (query: Parameters<typeof uncachedPublicService.list>[0], requestedPageSize?: number) => (
        uncachedPublicService.list(query, requestedPageSize)
      ),
      "gallery-list-public-taxonomy-v4",
      [PUBLIC_CACHE_TAGS.gallery],
    ),
    listRelated: cachePublicData(
      (designId: string, requestedLimit?: number) => (
        uncachedPublicService.listRelated(designId, requestedLimit)
      ),
      "gallery-related-public-taxonomy-v4",
      [PUBLIC_CACHE_TAGS.gallery],
    ),
  });
  return Object.freeze({
    repository,
    store,
    publicService,
    isPublicImageAvailable,
    displaySelectionService: createDesignSelectionService({
      findActiveDesign,
      imageAvailable: isPublicImageAvailable,
    }),
    selectionService: createDesignSelectionService({
      findActiveDesign,
      imageAvailable: (storageKey) => store.isAvailable(storageKey),
    }),
  });
}

export function getGalleryRuntime() {
  runtime ??= createRuntime();
  return runtime;
}
