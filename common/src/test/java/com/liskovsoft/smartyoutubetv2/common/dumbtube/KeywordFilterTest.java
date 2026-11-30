package com.liskovsoft.smartyoutubetv2.common.dumbtube;

import com.liskovsoft.mediaserviceinterfaces.data.MediaGroup;

import org.junit.Test;

import java.util.Arrays;
import java.util.List;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

/**
 * [DumbTube] Blocked keywords: parsing and matching (plain JUnit, no Android needed).
 */
public class KeywordFilterTest {
    @Test
    public void parsesWhatTheUserTyped() {
        assertEquals(Arrays.asList("spoiler", "minecraft", "game*", "the last of us"),
                KeywordFilter.parse("  Spoiler, MINECRAFT ,game*,\nThe   Last of Us, spoiler, , *"));
    }

    @Test
    public void wholeWordsOnly() {
        List<String> keywords = KeywordFilter.parse("cat");

        assertTrue(KeywordFilter.matchesAny("My cat is funny", keywords));
        assertTrue(KeywordFilter.matchesAny("CAT VIDEOS!!", keywords));
        assertTrue(KeywordFilter.matchesAny("cat's toy", keywords));
        assertFalse(KeywordFilter.matchesAny("Education is key", keywords));
        assertFalse(KeywordFilter.matchesAny("Catalina island", keywords));
    }

    @Test
    public void starMatchesLongerWords() {
        List<String> keywords = KeywordFilter.parse("game*");

        assertTrue(KeywordFilter.matchesAny("New games this week", keywords));
        assertTrue(KeywordFilter.matchesAny("Gameplay walkthrough", keywords));
        assertTrue(KeywordFilter.matchesAny("Best game ever", keywords));
        assertFalse(KeywordFilter.matchesAny("Endgame review", keywords)); // only word beginnings
    }

    @Test
    public void phrasesAndSymbols() {
        assertTrue(KeywordFilter.matchesAny("The Last  Of Us part 2", KeywordFilter.parse("the last of us")));
        assertTrue(KeywordFilter.matchesAny("Sponsored #ad", KeywordFilter.parse("#ad")));
        assertFalse(KeywordFilter.matchesAny("#adventure time", KeywordFilter.parse("#ad")));
        assertTrue(KeywordFilter.matchesAny("Learning C++ in 2026", KeywordFilter.parse("c++")));
        assertTrue(KeywordFilter.matchesAny("F1 highlights", KeywordFilter.parse("f1")));
        assertFalse(KeywordFilter.matchesAny("F150 review", KeywordFilter.parse("f1")));
    }

    @Test
    public void accentsAndOtherScripts() {
        assertTrue(KeywordFilter.matchesAny("Café tour", KeywordFilter.parse("café")));
        assertTrue(KeywordFilter.matchesAny("Обзор игры", KeywordFilter.parse("игры")));
    }

    @Test
    public void nothingBlockedMatchesNothing() {
        assertFalse(KeywordFilter.matchesAny("Anything", KeywordFilter.parse("")));
        assertFalse(KeywordFilter.matchesAny(null, KeywordFilter.parse("cat")));
    }

    @Test
    public void onlyTheseTabs() {
        for (int tab : new int[] {MediaGroup.TYPE_HOME, MediaGroup.TYPE_SUBSCRIPTIONS, LiveSection.SECTION_ID,
                MediaGroup.TYPE_SHORTS, MediaGroup.TYPE_TRENDING, MediaGroup.TYPE_MUSIC, MediaGroup.TYPE_NEWS,
                MediaGroup.TYPE_GAMING, MediaGroup.TYPE_SPORTS, MediaGroup.TYPE_MOVIES, MediaGroup.TYPE_LIVE,
                MediaGroup.TYPE_KIDS_HOME, MediaGroup.TYPE_NOTIFICATIONS}) {
            assertTrue("tab " + tab, KeywordFilter.isFilteredSection(tab));
        }
        for (int tab : new int[] {MediaGroup.TYPE_CHANNEL_UPLOADS, MediaGroup.TYPE_USER_PLAYLISTS, MediaGroup.TYPE_HISTORY,
                MediaGroup.TYPE_MY_VIDEOS, MediaGroup.TYPE_CHANNEL, MediaGroup.TYPE_SEARCH, MediaGroup.TYPE_SUGGESTIONS,
                MediaGroup.TYPE_PLAYBACK_QUEUE, MediaGroup.TYPE_BLOCKED_CHANNELS, MediaGroup.TYPE_SETTINGS,
                123456789 /* a pinned channel or playlist */}) {
            assertFalse("tab " + tab, KeywordFilter.isFilteredSection(tab));
        }
    }
}
