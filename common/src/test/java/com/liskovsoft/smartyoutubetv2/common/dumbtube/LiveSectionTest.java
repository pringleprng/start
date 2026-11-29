package com.liskovsoft.smartyoutubetv2.common.dumbtube;

import com.liskovsoft.mediaserviceinterfaces.data.MediaGroup;
import com.liskovsoft.mediaserviceinterfaces.data.MediaItem;

import org.junit.Test;

import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

/**
 * [DumbTube] LIVE! section: stream detection and loading the rows from feed pages (plain JUnit, no Android needed).
 */
public class LiveSectionTest {
    @Test
    public void detectsPastStreams() {
        assertTrue(LiveSection.isPastStream("Some Channel • 12K views • Streamed 2 days ago", null));
        assertTrue(LiveSection.isPastStream(null, "Streamed 3 hours ago"));
        assertTrue(LiveSection.isPastStream("1.2K views • STREAMED 1 week ago", null));
        assertTrue(LiveSection.isPastStream("Kanal • 500 Aufrufe • Vor 2 Tagen live übertragen", null));
        assertTrue(LiveSection.isPastStream("Chaîne • 3 k vues • Diffusé il y a 2 jours", null));
        assertTrue(LiveSection.isPastStream("Canal • 1 mil visualizações • Transmitido há 2 dias", null));
    }

    @Test
    public void detectsLiveNow() {
        // YouTube's flag
        assertTrue(LiveSection.isLiveNow(true, null, null, 0));
        // Flag missing: "LIVE" thumbnail overlay
        assertTrue(LiveSection.isLiveNow(false, "LIVE", "Some Channel • 1.2K watching", 0));
        assertTrue(LiveSection.isLiveNow(false, " live ", null, 0));
        // Flag and overlay missing: "... watching" on a video without a length
        assertTrue(LiveSection.isLiveNow(false, null, "Some Channel • 1.2K watching", 0));
    }

    @Test
    public void notLiveNow() {
        // Finished stream: has a length and says "Streamed"
        assertFalse(LiveSection.isLiveNow(false, "2:13:45", "Some Channel • 12K views • Streamed 2 days ago", 8_025_000));
        // Regular upload
        assertFalse(LiveSection.isLiveNow(false, "12:34", "Some Channel • 3K views • 2 days ago", 754_000));
        // "watching" text but the video has a length (e.g. a finished premiere)
        assertFalse(LiveSection.isLiveNow(false, "10:00", "Some Channel • 120 watching", 600_000));
        // A title-like badge that merely contains "live"
        assertFalse(LiveSection.isLiveNow(false, "LIVE AT WEMBLEY", null, 1_000));
    }

    @Test
    public void detectsUpcoming() {
        assertTrue(LiveSection.isUpcomingStream(true, null, null, 0));
        assertTrue(LiveSection.isUpcomingStream(false, "UPCOMING", null, 0));
        assertTrue(LiveSection.isUpcomingStream(false, null, "Channel • Scheduled for 11/22/26, 8:00 PM", 0));
        assertTrue(LiveSection.isUpcomingStream(false, null, "Channel • 52 waiting • Premieres 11/22/26", 0));
        // Normal upload / finished premiere with a length
        assertFalse(LiveSection.isUpcomingStream(false, "12:34", "Channel • 3K views • 2 days ago", 754_000));
        assertFalse(LiveSection.isUpcomingStream(false, "10:00", "Channel • Premiered 3 days ago", 600_000));
    }

    @Test
    public void ignoresRegularUploads() {
        assertFalse(LiveSection.isPastStream("Some Channel • 12K views • 2 days ago", "2 days ago"));
        assertFalse(LiveSection.isPastStream("Premiered 3 days ago", null));
        assertFalse(LiveSection.isPastStream(null, null));
        assertFalse(LiveSection.isPastStream("", ""));
    }

    @Test
    public void subscriptionsPageDropsAllStreams() {
        MediaItem upload = item("upload", false, "12:34", "Channel • 3K views • 2 days ago", 754_000);
        MediaItem live = item("live", true, "LIVE", "Channel • 1.2K watching", 0);
        MediaItem past = item("past", false, "2:13:45", "Channel • 12K views • Streamed 2 days ago", 8_025_000);
        MediaItem liveNoFlag = item("liveNoFlag", false, null, "Channel • 300 watching", 0);
        MediaItem upcoming = item("upcoming", false, "UPCOMING", "Channel • Scheduled for 11/22/26, 8:00 PM", 0);
        MediaItem upcomingNoBadge = item("upcomingNoBadge", false, null, "Channel • Premieres 11/22/26", 0);
        List<MediaItem> page = new ArrayList<>(Arrays.asList(live, upload, past, liveNoFlag, upcoming, upcomingNoBadge, null));

        LiveSection.removeStreams(page);

        assertEquals(Arrays.asList(upload, null), page);
    }

    @Test
    public void liveSectionSortsIntoThreeRows() {
        MediaItem upload = item("upload", false, "12:34", "Channel • 3K views • 2 days ago", 754_000);
        MediaItem live = item("live", true, "LIVE", "Channel • 1.2K watching", 0);
        MediaItem upcoming = item("upcoming", false, "UPCOMING", "Channel • Scheduled for 11/22/26, 8:00 PM", 0);
        MediaItem past = item("past", false, "2:13:45", "Channel • 12K views • Streamed 2 days ago", 8_025_000);
        List<MediaItem> liveRow = new ArrayList<>();
        List<MediaItem> upcomingRow = new ArrayList<>();
        List<MediaItem> pastRow = new ArrayList<>();

        LiveSection.classify(Arrays.asList(upload, live, upcoming, past, live), liveRow, upcomingRow, pastRow, new HashSet<>());

        assertEquals(Arrays.asList(live), liveRow); // duplicates dropped
        assertEquals(Arrays.asList(upcoming), upcomingRow);
        assertEquals(Arrays.asList(past), pastRow);
    }

    @Test
    public void readOnlyPageIsLeftAlone() {
        MediaItem past = item("past", false, "2:13:45", "Channel • Streamed 2 days ago", 8_025_000);
        List<MediaItem> page = Arrays.asList(past); // fixed-size: remove() not supported

        LiveSection.removeStreams(page);

        assertEquals(1, page.size());
    }

    // ---------- Loading the section (fake feed pages) ----------

    @Test
    public void liveStreamsOnLaterPagesAreFound() throws Exception {
        FakeFeed feed = new FakeFeed(
                page(live("liveTop"), upload("u1"), past("p1")),
                page(upload("u2"), upcoming("soon")),
                page(live("liveDeep"), past("p2"))); // started hours ago: further down the feed
        List<List<MediaGroup>> sent = load(feed);

        // "Live now" right away from the first page...
        assertEquals(Arrays.asList("Live now"), titles(sent.get(0)));
        assertEquals(Arrays.asList("liveTop"), ids(sent.get(0).get(0)));

        // ...then everything: "Live now" again with the deeper one (LiveGridRows adds it to the shown row)
        assertEquals(Arrays.asList("Live now", "Upcoming", "Past live streams"), titles(sent.get(1)));
        assertEquals(Arrays.asList("liveTop", "liveDeep"), ids(sent.get(1).get(0)));
        assertEquals(Arrays.asList("soon"), ids(sent.get(1).get(1)));
        assertEquals(Arrays.asList("p1", "p2"), ids(sent.get(1).get(2)));
    }

    @Test
    public void scansAllPagesEvenWithManyPastStreams() throws Exception {
        List<List<MediaItem>> pages = new ArrayList<>();
        for (int i = 0; i < LiveSection.FIRST_LOAD_MAX_PAGES - 1; i++) {
            List<MediaItem> items = new ArrayList<>();
            for (int j = 0; j < 40; j++) {
                items.add(past("p" + i + "_" + j));
            }
            pages.add(items);
        }
        pages.add(page(live("liveOnLastPage")));
        List<List<MediaGroup>> sent = load(new FakeFeed(pages));

        MediaGroup liveRow = rowOf(sent, "Live now");
        assertEquals(Arrays.asList("liveOnLastPage"), ids(liveRow));
        assertEquals(40 * (LiveSection.FIRST_LOAD_MAX_PAGES - 1), rowOf(sent, "Past live streams").getMediaItems().size());
    }

    @Test
    public void noLiveOnFirstPageStillShowsLiveFirst() throws Exception {
        List<List<MediaGroup>> sent = load(new FakeFeed(page(past("p1")), page(live("l1"))));

        assertEquals(1, sent.size()); // nothing to show early
        assertEquals(Arrays.asList("Live now", "Past live streams"), titles(sent.get(0)));
    }

    @Test
    public void duplicatesAcrossPagesAreDropped() throws Exception {
        List<List<MediaGroup>> sent = load(new FakeFeed(page(past("p1")), page(past("p2")), page(upload("u"), past("p1"), past("p3"))));

        assertEquals(Arrays.asList("p1", "p2", "p3"), ids(rowOf(sent, "Past live streams")));
    }

    @Test
    public void failingLaterPageKeepsWhatWasFound() throws Exception {
        FakeFeed feed = new FakeFeed(page(live("l1"), past("p1")), page(past("p2")), page(past("p3")));
        feed.failAt = 2; // third page fails
        List<List<MediaGroup>> sent = load(feed);

        assertEquals(Arrays.asList("Live now"), titles(sent.get(0)));
        List<MediaGroup> rows = sent.get(sent.size() - 1);
        assertEquals(Arrays.asList("Past live streams"), titles(rows)); // "Live now" already shown, nothing new
        assertEquals(Arrays.asList("p1", "p2"), ids(rows.get(0)));
        assertNotNull("can retry from the last good page", rows.get(0).getNextPageKey());
    }

    @Test(expected = java.io.IOException.class)
    public void failingFirstPageIsReported() throws Exception {
        FakeFeed feed = new FakeFeed(page(live("l1")));
        feed.failAt = 0;
        load(feed);
    }

    @Test
    public void endOfFeedOffersNoMore() throws Exception {
        List<List<MediaGroup>> sent = load(new FakeFeed(page(past("p1"))));

        assertNull(rowOf(sent, "Past live streams").getNextPageKey());
    }

    @Test
    public void loadMoreContinuesFromTheLastPage() throws Exception {
        FakeFeed feed = new FakeFeed(pastPages(LiveSection.FIRST_LOAD_MAX_PAGES + 2));
        MediaGroup first = rowOf(load(feed), "Past live streams");
        assertEquals(LiveSection.FIRST_LOAD_MAX_PAGES, first.getMediaItems().size());
        assertNotNull(first.getNextPageKey());

        MediaGroup more = LiveSection.loadMorePast(feed, (LiveSection.LiveGroup) first);

        assertNotNull(more);
        assertEquals("Past live streams", more.getTitle());
        assertEquals(Arrays.asList("deep" + LiveSection.FIRST_LOAD_MAX_PAGES, "deep" + (LiveSection.FIRST_LOAD_MAX_PAGES + 1)), ids(more));
        assertNull("end of the feed", more.getNextPageKey());
    }

    @Test
    public void loadMoreKeepsWhatItFoundWhenAPageFails() throws Exception {
        FakeFeed feed = new FakeFeed(pastPages(LiveSection.FIRST_LOAD_MAX_PAGES + 3));
        MediaGroup first = rowOf(load(feed), "Past live streams");
        feed.failAt = LiveSection.FIRST_LOAD_MAX_PAGES + 1;

        MediaGroup more = LiveSection.loadMorePast(feed, (LiveSection.LiveGroup) first);

        assertEquals(Arrays.asList("deep" + LiveSection.FIRST_LOAD_MAX_PAGES), ids(more));
        assertNotNull("retry from the last good page", more.getNextPageKey());
    }

    private static List<List<MediaGroup>> load(FakeFeed feed) throws Exception {
        List<List<MediaGroup>> sent = new ArrayList<>();
        LiveSection.loadRows(feed, "Live now", "Upcoming", "Past live streams", rows -> sent.add(new ArrayList<>(rows)));
        return sent;
    }

    private static MediaGroup rowOf(List<List<MediaGroup>> sent, String title) {
        for (MediaGroup row : sent.get(sent.size() - 1)) {
            if (title.equals(row.getTitle())) return row;
        }
        throw new AssertionError("no row " + title);
    }

    private static List<String> titles(List<MediaGroup> rows) {
        List<String> titles = new ArrayList<>();
        for (MediaGroup row : rows) titles.add(row.getTitle());
        return titles;
    }

    private static List<String> ids(MediaGroup row) {
        List<String> ids = new ArrayList<>();
        for (MediaItem item : row.getMediaItems()) ids.add(item.getVideoId());
        return ids;
    }

    private static List<List<MediaItem>> pastPages(int count) {
        List<List<MediaItem>> pages = new ArrayList<>();
        for (int i = 0; i < count; i++) pages.add(page(past("deep" + i)));
        return pages;
    }

    private static List<MediaItem> page(MediaItem... items) {
        return new ArrayList<>(Arrays.asList(items));
    }

    private static MediaItem live(String id) { return item(id, true, "LIVE", "Channel • 1.2K watching", 0); }
    private static MediaItem upload(String id) { return item(id, false, "12:34", "Channel • 3K views • 2 hours ago", 754_000); }
    private static MediaItem past(String id) { return item(id, false, "2:13:45", "Channel • 12K views • Streamed 2 days ago", 8_025_000); }
    private static MediaItem upcoming(String id) { return item(id, false, "UPCOMING", "Channel • Scheduled for 11/30/26, 8:00 PM", 0); }

    /** Feed pages in order: every page but the last has a next-page key. failAt: index of the page whose load throws. */
    private static final class FakeFeed implements LiveSection.Feed {
        private final List<MediaGroup> mPages = new ArrayList<>();
        int failAt = -1;

        @SafeVarargs
        FakeFeed(List<MediaItem>... pages) {
            this(Arrays.asList(pages));
        }

        FakeFeed(List<List<MediaItem>> pages) {
            for (int i = 0; i < pages.size(); i++) {
                mPages.add(group(pages.get(i), i + 1 < pages.size() ? "key" + (i + 1) : null));
            }
        }

        @Override
        public MediaGroup first() throws Exception {
            return at(0);
        }

        @Override
        public MediaGroup next(MediaGroup page) throws Exception {
            int index = mPages.indexOf(page);
            return index == -1 ? null : at(index + 1);
        }

        private MediaGroup at(int index) throws Exception {
            if (index == failAt) throw new java.io.IOException("network");
            return index < mPages.size() ? mPages.get(index) : null;
        }

        private static MediaGroup group(List<MediaItem> items, String nextKey) {
            return (MediaGroup) Proxy.newProxyInstance(MediaGroup.class.getClassLoader(), new Class<?>[] {MediaGroup.class},
                    (proxy, method, args) -> {
                        switch (method.getName()) {
                            case "getMediaItems": return items;
                            case "getNextPageKey": return nextKey;
                            case "getType": return MediaGroup.TYPE_SUBSCRIPTIONS;
                            case "isEmpty": return items.isEmpty();
                            case "hashCode": return System.identityHashCode(proxy);
                            case "equals": return proxy == args[0];
                            case "toString": return "page " + items;
                        }
                        Class<?> type = method.getReturnType();
                        if (type == boolean.class) return false;
                        if (type == int.class) return 0;
                        return null;
                    });
        }
    }

    /** Minimal fake feed item. */
    private static MediaItem item(String videoId, boolean live, String badge, String info, long durationMs) {
        return (MediaItem) Proxy.newProxyInstance(MediaItem.class.getClassLoader(), new Class<?>[] {MediaItem.class},
                (proxy, method, args) -> {
                    switch (method.getName()) {
                        case "getVideoId": return videoId;
                        case "isLive": return live;
                        case "getBadgeText": return badge;
                        case "getSecondTitle": return info;
                        case "getDurationMs": return durationMs;
                        case "toString": return videoId;
                        case "hashCode": return videoId.hashCode();
                        case "equals": return proxy == args[0];
                    }
                    Class<?> type = method.getReturnType();
                    if (type == boolean.class) return false;
                    if (type == int.class) return 0;
                    if (type == long.class) return 0L;
                    if (type == double.class) return 0.0;
                    return null;
                });
    }
}
