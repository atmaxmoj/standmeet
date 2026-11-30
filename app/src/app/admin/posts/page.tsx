import { PostsSection } from '@/components/admin/sections/PostsSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.posts');

export default function AdminPostsPage() {
  return <PostsSection />;
}
