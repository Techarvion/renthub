import { EditTenantPost } from "@/components/tenant-post-form";

export default async function EditPostPage({ params }) {
  const { id } = await params;
  return <EditTenantPost postId={id} />;
}
