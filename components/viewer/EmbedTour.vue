<template>
  <!-- The 360 viewer as the embed page loads it. A file of its own, imported only
       there: the server page then lists the viewer's scripts in its head, and they
       download with the page. Asked for as LazyViewerPsvViewer they were in a chunk
       shared with /p, which the page doesn't list, so they waited until the page's
       first scripts had run (0.5-0.9 s later). Cars still don't download them. -->
  <ViewerPsvViewer />
</template>
