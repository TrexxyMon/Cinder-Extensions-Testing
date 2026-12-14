# I Am Going To Read

Refresh **Cinder Private Extensions** under **Settings > Extensions** in Cinder 1.2.4 or later. Search for **I Am Going To Read** and install either source or both. Neither requires a debrid account.

Both sources search the [existing shelf](https://iamgoingtoread.web.app/#shelfSection). Search by title, author or series. The website's wider search can request additions to the shared server. These extensions only read available titles and never submit requests. After a book appears on the website, allow a few minutes for the in-memory catalog to refresh.

## Ebooks

Select an EPUB or PDF edition to download it. An ebook collection can appear as many results, one per supported file. Collection entries use individual filenames and omit the collection's cover and author to avoid assigning incorrect metadata. Search includes collection entries even when the popular and most downloaded lists omit them. PDFs packaged with audio are excluded because many are supplementary material.

## Audiobooks

Use **Listen** on an audio-capable build or download the book. The extension gets temporary links from the website's player when playback or download starts. If a link expires, reopen the book to request a fresh one. Cinder inspects each track, so books with many files can take longer to prepare.

The source accepts MP3, M4A, M4B, FLAC and WAV. For multipart books, the site's player supplies the track order. The extension checks that the list matches the shelf count and includes the selected release's primary file. Missing, repeated and unsupported tracks stop resolution.

## Validation

The two scripts were loaded through Cinder's JavaScript sandbox in Node with a network adapter. Live checks covered browsing, search, edition resolution and HTTP byte ranges for an EPUB, a PDF, one M4B and the first and last MP3 files of 10-track and 24-track books. Cinder's audio validator accepted all three track lists. Full transfers and installed Android and iOS playback still need testing.

## Maintenance

Edit `scripts/build-iamgoingtoread.cjs` and run `node scripts/build-iamgoingtoread.cjs` to regenerate both standalone bundles. Keep the catalog script URLs pinned to the commit containing those files. Run `node --test tests/iamgoingtoread.test.cjs` for the offline checks. If the website changes its API or file host, verify the current public shelf and player URLs before updating the host checks.
