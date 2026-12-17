"""File storage behind one interface (engineering design, Portability rules).

Browsers upload straight to storage with a short-lived signed URL, so a file never passes through a
service's request body (Vercel caps those at 4.5 MB). The service then reads the file back to check it.

- `local`: files in a folder (STORAGE_LOCAL_DIR). The signed URL points at the owning service's
  `PUT .../uploads/{token}` route, which calls `LocalStorage.accept`. For development and tests.
- `supabase`: Supabase Storage in a private bucket, through its REST API with the service role key.
- S3 comes with the AWS move: the same three methods.
"""

from hirevine_storage.storage import (
    LocalStorage,
    ObjectNotFound,
    Storage,
    StorageSettings,
    SupabaseStorage,
    UploadRejected,
    UploadTarget,
    make_storage,
)

__all__ = ["LocalStorage", "ObjectNotFound", "Storage", "StorageSettings", "SupabaseStorage", "UploadRejected",
           "UploadTarget", "make_storage"]
