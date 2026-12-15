import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { safeJsonParse } from '@/lib/dispatcher'
import PostEditorForm from '@/components/PostEditorForm'

export const dynamic = 'force-dynamic'

export default async function EditarMateriaPage({
  params,
}: {
  params: { id: string }
}) {
  const post = await prisma.centralPost.findUnique({
    where: { id: params.id },
    include: {
      dispatches: {
        include: {
          site: { select: { id: true, name: true, kind: true, baseUrl: true } },
        },
      },
    },
  })

  if (!post) notFound()

  return (
    <PostEditorForm
      isEditing={true}
      initialData={{
        id: post.id,
        title: post.title,
        slug: post.slug,
        excerpt: post.excerpt,
        contentHtml: post.contentHtml,
        coverImage: post.coverImage,
        authorName: post.authorName,
        categories: safeJsonParse<string[]>(post.categoriesJson, ['todas-as-noticias']),
        tags: safeJsonParse<string[]>(post.tagsJson, []),
        featured: post.featured,
        status: post.status,
        publishedAt: post.publishedAt.toISOString(),
        dispatches: post.dispatches.map((d) => ({
          id: d.id,
          siteId: d.siteId,
          targetStatus: d.targetStatus,
          targetCategoryIdsJson: d.targetCategoryIdsJson,
          featuredOnTarget: d.featuredOnTarget,
          scheduledFor: d.scheduledFor ? d.scheduledFor.toISOString() : null,
          state: d.state,
          remotePostId: d.remotePostId,
          remoteUrl: d.remoteUrl,
          errorMessage: d.errorMessage,
          lastDispatchedAt: d.lastDispatchedAt ? d.lastDispatchedAt.toISOString() : null,
          site: d.site,
        })),
      }}
    />
  )
}
