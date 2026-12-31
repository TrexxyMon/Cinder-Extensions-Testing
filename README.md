# Cinder Private Extensions

A collection of JS-based extensions for the [Cinder Reader](https://github.com/TrexxyMon/Cinder).

## Repository URL
To use these extensions in Cinder, go to **Settings > Extensions > Add Repository** and paste the following URL:

```
https://raw.githubusercontent.com/TrexxyMon/Cinder-Extensions-Testing/main/repo.json
```

## GitHub Repository
[TrexxyMon/Cinder-Extensions-Testing](https://github.com/TrexxyMon/Cinder-Extensions-Testing)

## Available Extensions
- **[The Last Shelf](docs/thelastshelf.md)** searches for individual books by title, author, ISBN or book link. Requires Cinder 1.2.5 or later with individual torrent file selection and a connected debrid service.
- **XOXOComic** searches western comics and browses Popular Comics and Latest Updates. Open a series to read its issues. No debrid account is needed. Some images also fail in the site's own reader. If the first image returns an HTML error page, Cinder reports it. Later pages can still be unavailable.
- **DownMagaz** with direct DownUp downloads is now in the public catalog. If you used the private preview, update or install the public **DownMagaz** extension and choose your download service in its settings. [DownMagaz setup](https://github.com/TrexxyMon/Cinder-Extensions/blob/main/docs/downmagaz.md)
- **ReleaseBB Magazines** appears in Magazine search and browses recent issues. Downloads use a connected debrid service. If an article only shows protected buttons, the extension checks the issue's public comments for matching PDF mirrors on FileQ, Uploady, or Rapidgator.
- **PDFMagaz** searches and browses PDF magazine issues. NovaFile is tried first. When an issue has only NitroFlare, or its NovaFile links return 404/410, NitroFlare requires Real-Debrid. Enable **Use NitroFlare via Real-Debrid** in extension settings to retry an issue whose NovaFile link your service rejects. TorBox lists NovaFile as unsupported.
- **Mobilism**: On-device forum search with your website login, release metadata, supported direct links and optional debrid. Books by default; audiobook results are opt-in. See [setup, host limitations and validation status](docs/mobilism.md).
- **Z-Library (Direct)**: Scrapes Z-Library mirrors with IP rotation and Cloudflare bypass.
- **JNovels**: Searches JNovels light novel EPUB/PDF posts with on-device link resolution.
- **NovelUpdates**: Searches and discovers translated web novels, loads rich series metadata, and builds available translator chapters into EPUB. Use the extension website button for sessions that require login.
- **ReadComicsOnline**: Searches, browses, and reads western comics from ReadComicsOnline.ru with direct requests and browser fallback.

## Moved to the public repository

**Libcats / BookSee** is now in the [main catalog](https://github.com/TrexxyMon/Cinder-Extensions#how-to-install).
In Cinder `1.2.5` or later, keep the extension installed, add the main repository
if needed, refresh both repositories and open **Updates** to install `0.1.1-cinder`
or later. The extension and book IDs stay the same.
See [Libcats / BookSee setup and download help](https://github.com/TrexxyMon/Cinder-Extensions/blob/main/docs/libcats.md).

**WeLib** is now in the [public catalog](https://github.com/TrexxyMon/Cinder-Extensions#how-to-install).
Keep WeLib installed, refresh both repositories and open **Updates** to get
`0.1.2-cinder` or later. The extension and book IDs stay the same.
See [WeLib downloads and sign-in](https://github.com/TrexxyMon/Cinder-Extensions/blob/main/docs/welib.md).

**GetComics** is now in the [public catalog](https://github.com/TrexxyMon/Cinder-Extensions#how-to-install).
Keep it installed, refresh both repositories and open **Updates** to get `0.1.1-cinder`
or later. See [GetComics setup and supported files](https://github.com/TrexxyMon/Cinder-Extensions/blob/main/docs/getcomics.md).

**I Am Going To Read Ebooks** and **I Am Going To Read Audiobooks** are now in the
[public catalog](https://github.com/TrexxyMon/Cinder-Extensions#how-to-install).
Refresh both repositories and update each installed source to `0.1.1-cinder` or later.
Keep your existing installations so the same extension and book IDs carry over.
See [setup and supported formats](https://github.com/TrexxyMon/Cinder-Extensions/blob/main/docs/iamgoingtoread.md).

**MagazineLib** is available from the [public Cinder Extensions catalog](https://github.com/TrexxyMon/Cinder-Extensions#how-to-install). Refresh both catalogs and update MagazineLib in place to use it in Magazine search.

**Audiozaic**, **BookAudioBooks**, and **FullLengthAudioBooks** now come from the
[public Cinder Extensions catalog](https://raw.githubusercontent.com/TrexxyMon/Cinder-Extensions/main/repo.json).
In Cinder, add that catalog under **Settings > Extensions > Add Repository**,
refresh both catalogs, then update the installed extensions. The public versions
use the same extension IDs, so existing installations can update in place.

**GoldenAudiobooks, AudioBookBay, Knaben Audiobooks, and The Pirate Bay Audiobooks** are now
maintained in the [public repository](https://github.com/TrexxyMon/Cinder-Extensions)
and are no longer listed in this testing catalog. Add the
[public repository manifest](https://raw.githubusercontent.com/TrexxyMon/Cinder-Extensions/main/repo.json),
refresh both repositories, and update the installed extensions. Do not uninstall:
their extension IDs, release IDs, and settings keys are unchanged.

GoldenAudiobooks requires **no debrid**; AudioBookBay, Knaben Audiobooks, and
The Pirate Bay Audiobooks **require a connected debrid service**.

Public versions: GoldenAudiobooks `0.1.1-cinder`, AudioBookBay `0.1.5-cinder`, Knaben Audiobooks `0.1.3-cinder`,
and The Pirate Bay Audiobooks `0.1.4-cinder`. Their previous private scripts remain
unchanged so cached manifests and older installations keep working. New releases,
tests, and documentation belong in the public repository.

**Mayberry** is now maintained in [Cinder Extensions](https://github.com/TrexxyMon/Cinder-Extensions) and is no longer listed in this testing catalog. Add the [public repository manifest](https://raw.githubusercontent.com/TrexxyMon/Cinder-Extensions/main/repo.json), refresh repositories, and update Mayberry to `0.1.2-cinder`. The `mayberry` extension ID and book IDs are unchanged; do not uninstall it to migrate.

The existing `mayberry.js` file is retained unchanged at `0.1.1-cinder` only to keep the old script URL working for cached manifests and older installations. New releases belong in the public repository.

## Disclaimer
These extensions are for testing purposes only. Please respect copyright laws and the terms of service of the respective providers.
