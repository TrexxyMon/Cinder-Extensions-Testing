# The Last Shelf for Cinder

Requires Cinder 1.2.5 or later with individual torrent file selection and a connected debrid service. Cinder 1.2.4 lacks the file selector. On older builds the extension stops before searching or transferring anything.

## Using the extension

Refresh Cinder Private Extensions, install The Last Shelf and enable it for book searches. The catalog is hosted by The Last Shelf. No local server, desktop client or copy of the index is required.

Search for a title, author, ISBN, edition MD5 or a link copied from [The Last Shelf search](https://thelastshelf.org/search/). Only use files you have the right to access. For transfers, configure a supported debrid service in Cinder. The extension has no debrid settings.

- The device sends the query to The Last Shelf's catalog. The project can see the request and the device's public IP. A selected edition's identifier is sent to the catalog to look up its individual file.
- Each page uses one request to the site's reduced-quota search for clients without the browser widget. Verification or rate-limit responses stop the request. The Last Shelf can change its policies or metadata at any time.
- Standalone EPUB, PDF, CBZ and CBR records are eligible. Empty or short pages can occur when the original results include only containers, unsupported formats or incomplete records. There is no fallback to a whole torrent, ZIP or TAR.
- Resolution rechecks the selected format, byte count, edition digest and active torrent. It asks the project's catalog for a single-file plan and polls for a limited time. It accepts known digest, numeric and opaque identifier filenames only. A changed, unknown or ambiguous mapping can prevent an edition from resolving.
- Cinder handles the provider request, including the torrent identifier. Cinder checks the relative path and size before device transfer and verifies the selected book's MD5 on completion. Version 0.1.1 supplies the full torrent size when the book record and plan agree. Cinder builds with the TorBox confirmation can then show the collection size and selected file size separately. Earlier builds ignore the extra size and keep their existing provider behavior. Seed counts do not guarantee availability.

## Maintenance

Run `node --test tests/thelastshelf.test.cjs` from this repository. The tests are offline. Integration checks used the [project's catalog interface](https://git.thelastshelf.org/thelastshelf/lastshelf) and compared two live results against torrent metadata. No debrid credentials or book transfers were used. Before wider distribution, recheck service access rules and test an authorized file end to end on both platforms.
