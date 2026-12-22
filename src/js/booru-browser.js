// --- HTML Entity Decoder ---
function decodeHtmlEntities(text) {
  const textarea = document.createElement('textarea');
  textarea.innerHTML = text;
  return textarea.value;
}

// --- Booru Gallery Counter Logic ---
function updateBooruGalleryCounter() {

  if (document.getElementById('booru-content')?.style.display == 'none')
    return; // Don't show counter if total count is hidden (e.g., in downloads gallery)

  const gallery = document.getElementById('gallery-wrapper');
  const booruGallery = document.getElementById('booru-gallery');
  const counter = document.getElementById('booru-gallery-counter');

  // Determine if we're in downloads gallery mode
  let isDownloadsGallery = booruGallery.classList.contains('downloads-gallery');
  let totalCount = totalResultCount;

  if (isDownloadsGallery) {
    counter.classList.add('downloads');
    // Use the number of downloaded posts as the total
    // Try to get the posts from the DOM or window
    if (window.isViewingDownloadsGallery && typeof dbStore !== 'undefined' && dbStore) {
      // Try to get the current rendered posts (filtered or not)
      const items = gallery.querySelectorAll('.booru-image-item');
      totalCount = items.length;
    } else if (window.downloadedPosts && Array.isArray(window.downloadedPosts)) {
      totalCount = window.downloadedPosts.length;
    }
  } else {
    counter.classList.remove('downloads');
  }
  if (totalCount === 0) {
    counter.style.opacity = '0';
    return;
  } else {
    counter.style.opacity = '1';
  }

  counter.title = totalCount ? totalCount.toString() : 'unknown';
  // Get the visible viewport boundaries
  const viewportTop = window.scrollY;
  const viewportBottom = viewportTop + window.innerHeight;
  // Find the highest data-index of any image currently visible in the viewport
  const images = Array.from(gallery.querySelectorAll('img[data-index]'));
  let maxIdx = 0;
  images.forEach(img => {
    const imgRect = img.getBoundingClientRect();
    const imgTop = imgRect.top + window.scrollY;
    const imgBottom = imgRect.bottom + window.scrollY;
    // Check if any part of the image is visible in the viewport
    if (imgBottom > viewportTop && imgTop < viewportBottom) {
      maxIdx = Math.max(maxIdx, parseInt(img.getAttribute('data-index'), 10));
    }
  });

  function formatNumber(num) {
    if (num === null || num === undefined) return '?';
    let s = num.toString();
    const stringLength = s.replace('+', '').length;
    
    if (stringLength > 6) s = s.slice(0, stringLength - 6) + 'M+';
    else if (stringLength > 3) s = s.slice(0, stringLength - 3) + 'k+';
    return s;
  }

  const currentEl = document.getElementById('booru-counter-current');
  const totalEl = document.getElementById('booru-counter-total');
  if (currentEl && totalEl && typeof window.Odometer !== 'undefined') {
    if (!currentEl._odometer) {
      currentEl._odometer = new window.Odometer({ el: currentEl, value: 0, format: 'd', duration: 500 });
    }
    if (maxIdx >= 1000) {
      currentEl.style.fontSize = '9px';
    } else {
      currentEl.style.fontSize = '';
    }
    currentEl._odometer.update(maxIdx);
    totalEl.innerHTML = formatNumber(totalCount);
  } else {
    // Fallback if Odometer is not yet loaded
    counter.innerHTML = formatNumber(maxIdx) + '<br><b>/ ' + formatNumber(totalCount) + '</b>';
  }
}
function fillBooruEndTags() {
  const endTagsEl = document.getElementById('booru-end-tags');
  if (!endTagsEl) return;
  // Gather all tags from all images in the gallery
  const tagCounts = {};
  const posts = window.booruPosts || [];
  posts.forEach(post => {
    if (Array.isArray(post.tags)) {
      post.tags.forEach(tag => {
        if (!tag) return;
        const userInput = document.getElementById('search-filter-input')?.value.toLowerCase().split(' ') || [];
        if (userInput.includes(tag.toLowerCase())) return; // Skip tags already in search input 
        if (tag != 'male' && tag != 'female' && tag != '1girl' && tag != '1boy' && tag != 'mammal' && tag != 'penis' && tag != 'sex' && tag != 'anthro' && tag != 'cum' && tag != 'balls' && tag != 'conditional_dnp' && tag != 'furry' && tag != 'pussy' && tag != 'vagina' && tag != 'hi_res' && tag != 'absurd_res' && tag != 'fur' && tag != 'genitals' && tag != 'ass' && tag != 'hair' && tag != 'clothing' && tag != 'eyebrows' && tag != 'bodily_fluids' && tag != 'genital_fluids' && tag != 'erection' && tag != 'text' && tag != 'anus') // Skip common tags
          tagCounts[tag] = (tagCounts[tag] || 0) + 1;
      });
    }
  });
  // Get top 10 tags by count
  const topTags = Object.entries(tagCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxRecommendedTags)
    .map(([tag]) => tag);
  // Clear and fill the element
  endTagsEl.innerHTML = '';
  topTags.forEach(tag => {
    const tagSpan = document.createElement('span');
    tagSpan.className = 'booru-tag';
    tagSpan.textContent = decodeHtmlEntities(tag);

    tagSpan.addEventListener('click', (e) => {
      if (searchFilterInput) {
        e.stopPropagation();
        toggleTagInSearch(tag);
      }
    });
    
    tagSpan.addEventListener('mousedown', (e) => {
      if (e.button === 1) { // Middle mouse button
        e.preventDefault();
        e.stopPropagation();
        // Create new tab with this tag
        if (typeof createNewBooruTab === 'function') {
          createNewBooruTab(tag);
        }
      }
    });
    
    endTagsEl.appendChild(tagSpan);
  });
}

function setupBooruGalleryCounter() {
  const gallery = document.getElementById('booru-gallery');
  if (!gallery) return;
  
  // Clean up previous setup if exists
  if (window.booruGalleryCleanup) {
    window.booruGalleryCleanup.cleanup();
  }
  
  // Create new cleanup manager for this setup
  window.booruGalleryCleanup = new CleanupManager();
  const cleanup = window.booruGalleryCleanup;

  // The actual scrolling container is .booru-content (overflow:auto), not the window.
  // scroll events do NOT bubble, so window listeners miss them entirely.
  const scrollContainer = document.querySelector('.booru-content') || gallery;
  
  let ticking = false;
  function requestCounterUpdate() {
    if (!ticking) {
      window.requestAnimationFrame(() => {
        updateBooruGalleryCounter();
        ticking = false;
      });
      ticking = true;
    }
  }
  // Listen on the real scroll container, gallery, and window as fallback
  cleanup.addEventListener(scrollContainer, 'scroll', requestCounterUpdate, { passive: true });
  cleanup.addEventListener(gallery, 'scroll', requestCounterUpdate, { passive: true });
  cleanup.addEventListener(window, 'scroll', requestCounterUpdate, { passive: true });
  cleanup.addEventListener(scrollContainer, 'wheel', requestCounterUpdate, { passive: true });
  cleanup.addEventListener(gallery, 'wheel', requestCounterUpdate, { passive: true });
  cleanup.addEventListener(window, 'wheel', requestCounterUpdate, { passive: true });
  cleanup.addEventListener(scrollContainer, 'touchmove', requestCounterUpdate, { passive: true });
  cleanup.addEventListener(gallery, 'touchmove', requestCounterUpdate, { passive: true });
  cleanup.addEventListener(window, 'touchmove', requestCounterUpdate, { passive: true });

  // Debounced handler for scroll end (fires after user stops scrolling)
  let scrollEndTimer = null;
  function handleScrollEnd() {
    if (scrollEndTimer) clearTimeout(scrollEndTimer);
    scrollEndTimer = cleanup.setTimeout(() => {
      updateBooruGalleryCounter();
    }, 120); // 120ms after last scroll event
  }
  cleanup.addEventListener(scrollContainer, 'scroll', handleScrollEnd, { passive: true });
  cleanup.addEventListener(gallery, 'scroll', handleScrollEnd, { passive: true });
  cleanup.addEventListener(window, 'scroll', handleScrollEnd, { passive: true });
  cleanup.addEventListener(scrollContainer, 'wheel', handleScrollEnd, { passive: true });
  cleanup.addEventListener(gallery, 'wheel', handleScrollEnd, { passive: true });
  cleanup.addEventListener(window, 'wheel', handleScrollEnd, { passive: true });
  cleanup.addEventListener(scrollContainer, 'touchmove', handleScrollEnd, { passive: true });
  cleanup.addEventListener(gallery, 'touchmove', handleScrollEnd, { passive: true });
  cleanup.addEventListener(window, 'touchmove', handleScrollEnd, { passive: true });

  // Detect scrollbar drag start/end using pointer events on the scroll container
  let isDraggingScrollbar = false;
  cleanup.addEventListener(scrollContainer, 'pointerdown', (e) => {
    if (e.pointerType === 'mouse') {
      isDraggingScrollbar = true;
      requestCounterUpdate(); // Scroll start
    }
  });
  cleanup.addEventListener(scrollContainer, 'pointerup', (e) => {
    if (isDraggingScrollbar) {
      isDraggingScrollbar = false;
      updateBooruGalleryCounter(); // Scroll end
    }
  });
  cleanup.addEventListener(gallery, 'pointerdown', (e) => {
    if (e.pointerType === 'mouse') {
      isDraggingScrollbar = true;
      requestCounterUpdate();
    }
  });
  cleanup.addEventListener(gallery, 'pointerup', (e) => {
    if (isDraggingScrollbar) {
      isDraggingScrollbar = false;
      updateBooruGalleryCounter();
    }
  });
  // Listen for resize events
  cleanup.addEventListener(window, 'resize', requestCounterUpdate, { passive: true });
  // Update counter after Justified Gallery layout
  if (typeof $ !== 'undefined' && gallery) {
    $(gallery).on('jg.complete', function() {
      requestCounterUpdate();
    });
  }
  // Also observe DOM changes in the gallery (e.g., images added/removed)
  const observer = new MutationObserver(requestCounterUpdate);
  cleanup.addObserver(observer);
  observer.observe(gallery, { childList: true, subtree: true });
  // Initial update
  requestCounterUpdate();
}

// Run setup when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  if (document.getElementById('booru-gallery-counter')) {
    setupBooruGalleryCounter();
  }
  fillBooruEndTags();
});

// Setup booru panel drag functionality with snap-to-state
function setupBooruPanelDrag() {
  const panelToggle = document.getElementById('booru-panel-toggle');
  const booruPanel = document.getElementById('booru-panel');
  const MAX_HEIGHT = 16; // vh
  const VELOCITY_THRESHOLD = 0.5; // px/ms - threshold for snap direction based on velocity
  
  let isDragging = false;
  let startY = 0;
  let lastY = 0;
  let lastTime = 0;
  let animationFrameId = null;
  let currentMouseY = 0;
  let isOpen = false;
  let initialPanelHeight = 0; // Track starting height for proper drag from any state
  
  panelToggle.addEventListener('mousedown', (e) => {
    isDragging = true;
    startY = e.clientY;
    lastY = e.clientY;
    currentMouseY = e.clientY;
    lastTime = Date.now();
    
    // Get current panel height in vh
    const currentHeight = booruPanel.style.height;
    // If height is in px (closed state), treat as 0vh for calculations
    initialPanelHeight = currentHeight.includes('px') ? 0 : parseFloat(currentHeight) || 0;
    
    panelToggle.classList.add('dragging');
    booruPanel.classList.add('dragging');
    // Start animation loop
    if (animationFrameId) cancelAnimationFrame(animationFrameId);
    animationFrameId = requestAnimationFrame(updatePanelHeight);
  });
  
  document.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    currentMouseY = e.clientY;
    lastY = e.clientY;
    lastTime = Date.now();
  });
  
  // Use requestAnimationFrame for smooth 60fps updates
  function updatePanelHeight() {
    if (!isDragging) return;
    
    // Calculate drag distance (positive = upward)
    const dragDistance = startY - currentMouseY;
    
    // Convert viewport pixels to vh units
    const viewportHeight = window.innerHeight;
    const dragPixelsToVh = (dragDistance / viewportHeight) * 100;
    
    // Add to initial height to allow proper dragging from any state
    const heightVh = Math.max(0, Math.min(MAX_HEIGHT, initialPanelHeight + dragPixelsToVh));
    
    // Update panel height immediately during drag
    booruPanel.style.height = heightVh + 'vh';
    
    // Continue animation loop
    animationFrameId = requestAnimationFrame(updatePanelHeight);
  }
  
  document.addEventListener('mouseup', () => {
    if (!isDragging) return;
    isDragging = false;
    panelToggle.classList.remove('dragging');
    booruPanel.classList.remove('dragging');
    if (animationFrameId) cancelAnimationFrame(animationFrameId);
    
    // Calculate velocity (pixels per millisecond)
    const dragDistance = startY - currentMouseY;
    const timeDiff = Date.now() - lastTime + 1; // Avoid division by 0
    const velocity = dragDistance / timeDiff; // Positive = upward (opening)
    
    // Get current panel height in vh
    const viewportHeight = window.innerHeight;
    const dragPixelsToVh = (dragDistance / viewportHeight) * 100;
    const currentHeightVh = initialPanelHeight + dragPixelsToVh;
    const normalizedHeight = currentHeightVh / MAX_HEIGHT; // 0 to 1
    
    // Determine target state:
    // - If > 50% open, snap to open (unless dragging down fast)
    // - If < 50% open, snap to closed (unless dragging up fast)
    // - Velocity can override position if significant
    let shouldOpen = false;
    
    if (Math.abs(velocity) > VELOCITY_THRESHOLD) {
      // Velocity-based decision (upward = positive = opening)
      shouldOpen = velocity > 0;
    } else {
      // Position-based decision
      shouldOpen = normalizedHeight > 0.5;
    }
    
    // Snap to target state
    isOpen = shouldOpen;
    booruPanel.classList.remove('dragging');
    booruPanel.style.height = shouldOpen ? (MAX_HEIGHT + 'vh') : '8px';
  });
}

// Setup sidebar drag functionality with snap-to-state
function setupSidebarCollapseDrag() {
  const sidebarCollapseDrag = document.getElementById('sidebar-collapse-drag');
  const sidebarContent = document.querySelector('.booru-sidebar .sidebar-content');
  const booru_sidebar = document.querySelector('.booru-sidebar');
  const MIN_WIDTH = 0; // px - minimum width when collapsed
  const MAX_WIDTH = 200; // px - maximum width when expanded
  const VELOCITY_THRESHOLD = 0.5; // px/ms - threshold for snap direction based on velocity
  
  // Validate DOM elements exist
  if (!sidebarCollapseDrag || !sidebarContent || !booru_sidebar) {
    console.warn('Sidebar elements not found, cannot initialize drag');
    return;
  }
  
  let isDragging = false;
  let startX = 0;
  let lastX = 0;
  let lastTime = 0;
  let animationFrameId = null;
  let currentMouseX = 0;
  let isOpen = window.sidebarOpen !== undefined ? window.sidebarOpen : true;
  let initialSidebarWidth = 0; // Track starting width for proper drag from any state
  
  // Apply initial state when function loads
  const initialWidth = isOpen ? MAX_WIDTH : MIN_WIDTH;
  sidebarContent.style.width = initialWidth + 'px';
  booru_sidebar.style.width = (initialWidth + 10) + 'px';
  booru_sidebar.style.minWidth = (initialWidth + 10) + 'px';
  booru_sidebar.style.maxWidth = (initialWidth + 10) + 'px';

  sidebarCollapseDrag.addEventListener('mousedown', (e) => {
    isDragging = true;
    startX = e.clientX;
    lastX = e.clientX;
    currentMouseX = e.clientX;
    lastTime = Date.now();
    
    // Get current sidebar width in pixels
    const currentWidth = sidebarContent.style.width;
    initialSidebarWidth = currentWidth ? parseFloat(currentWidth) : MAX_WIDTH;
    
    sidebarCollapseDrag.classList.add('dragging');
    booru_sidebar.classList.add('dragging');
    // Start animation loop
    if (animationFrameId) cancelAnimationFrame(animationFrameId);
    animationFrameId = requestAnimationFrame(updateSidebarWidth);
  });
  
  document.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    currentMouseX = e.clientX;
    lastX = e.clientX;
    lastTime = Date.now();
  });
  
  // Use requestAnimationFrame for smooth 60fps updates
  function updateSidebarWidth() {
    if (!isDragging) return;
    
    // Calculate drag distance (positive = rightward, expanding)
    const dragDistance = currentMouseX - startX;
    
    // Add to initial width to allow proper dragging from any state
    const newWidth = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, initialSidebarWidth + dragDistance));
    
    // Update sidebar width immediately during drag
    sidebarContent.style.width = newWidth + 'px';
    booru_sidebar.style.width = (newWidth + 10) + 'px'; // Add 10px for the drag handle
    booru_sidebar.style.minWidth = (newWidth + 10) + 'px';
    booru_sidebar.style.maxWidth = (newWidth + 10) + 'px';
    
    // Continue animation loop
    animationFrameId = requestAnimationFrame(updateSidebarWidth);
  }
  
  document.addEventListener('mouseup', () => {
    if (!isDragging) return;
    isDragging = false;
    sidebarCollapseDrag.classList.remove('dragging');
    booru_sidebar.classList.remove('dragging');
    if (animationFrameId) cancelAnimationFrame(animationFrameId);
    
    // Calculate velocity (pixels per millisecond)
    const dragDistance = currentMouseX - startX;
    const timeDiff = Date.now() - lastTime + 1; // Avoid division by 0
    const velocity = dragDistance / timeDiff; // Positive = rightward (expanding)
    
    const newWidth = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, initialSidebarWidth + dragDistance));
    const normalizedWidth = (newWidth - MIN_WIDTH) / (MAX_WIDTH - MIN_WIDTH); // 0 to 1
    
    // Determine target state:
    // - If > 50% open, snap to open
    // - If < 50% open, snap to closed
    // - Velocity can override position if significant
    let shouldOpen = false;
    
    if (Math.abs(velocity) > VELOCITY_THRESHOLD) {
      // Velocity-based decision (rightward = positive = opening)
      shouldOpen = velocity > 0;
    } else {
      // Position-based decision
      shouldOpen = normalizedWidth > 0.5;
    }
    
    // Snap to target state
    isOpen = shouldOpen;
    window.sidebarOpen = isOpen; // Save state to window for persistence
    booru_sidebar.classList.remove('dragging');
    const targetWidth = shouldOpen ? MAX_WIDTH : MIN_WIDTH;
    sidebarContent.style.width = targetWidth + 'px';
    booru_sidebar.style.width = (targetWidth + 10) + 'px';
    booru_sidebar.style.minWidth = (targetWidth + 10) + 'px';
    booru_sidebar.style.maxWidth = (targetWidth + 10) + 'px';
    
    // Save session with new sidebar state
    if (typeof saveSession === 'function') {
      saveSession();
    }
  });
}

// Initialize downloads panel (no-op, empty rows already in HTML)
function initDownloadsPanelEmptyState() {
  // Empty rows are pre-populated in HTML, nothing to do
}

// Show empty state placeholder (no-op)
function showDownloadsPanelEmptyState() {
  // Empty rows are pre-populated in HTML, nothing to do
}

// Remove empty rows when items are added (no-op)
function removeDownloadsPanelEmptyState() {
  // Empty rows are used as placeholders, nothing to do
}


// Add downloaded item to the panel as a table row
function addDownloadedItemToPanel(mediaElement, post) {
  const table = document.getElementById('booru-panel-downloads');
  if (!table) return;
  
  // Get current date/time for the download
  const now = new Date();
  const downloadDateStr = now.toLocaleString();
  
  // Get upload date from post - createdAt is in milliseconds
  let uploadDate = null;
  if (post.createdAt) {
    uploadDate = new Date(post.createdAt);
  }
  const uploadDateStr = uploadDate ? uploadDate.toLocaleString() : '-';
  
  // Get artist - check for "artists" array first (it's the actual property name)
  let artist = '-';
  if (Array.isArray(post.artists) && post.artists.length > 0) {
    const tempArtist = post.artists.join(', ');
    if (tempArtist.trim() != 'Unknown') {
      artist = tempArtist;
    }
  }
  
  // Get source
  const source = post.source || '-';
  
  // Get ID
  const id = post.id || '-';
  
  // Always create a new row for each download (not reusing empty rows)
  const row = document.createElement('tr');
  row.className = 'booru-download-row';
  
  // Add is-gif class if this is a GIF
  const isGif = mediaElement.dataset.isGif === 'true';
  if (isGif || (post.thumbnailUrl && post.thumbnailUrl.toLowerCase().endsWith('.gif'))) {
    row.classList.add('is-gif');
  }
  
  // Set background image for the row (no filter - we'll handle styling in CSS)
  const bgImageUrl = getImageUrl(post.thumbnailUrl || post.imageUrl);
  
  // Create preview cell with background image
  const previewCell = document.createElement('td');
  previewCell.className = 'preview-cell';
  previewCell.style.backgroundImage = `url('${bgImageUrl}')`.replace(/'/g, '"');
  previewCell.style.backgroundSize = 'cover';
  previewCell.style.backgroundPosition = 'center';
  previewCell.style.backgroundRepeat = 'no-repeat';
  
  // Create ID cell
  const idCell = document.createElement('td');
  idCell.textContent = id;
  idCell.title = id;
  
  // Create URL cell
  const urlCell = document.createElement('td');
  urlCell.textContent = post.imageUrl;
  urlCell.title = post.imageUrl;
  
  // Create artists cell
  const artistsCell = document.createElement('td');
  artistsCell.textContent = artist;
  artistsCell.title = artist;
  
  // Create source cell
  const sourceCell = document.createElement('td');
  sourceCell.textContent = source;
  sourceCell.title = source;
  
  // Create upload date cell
  const uploadDateCell = document.createElement('td');
  uploadDateCell.textContent = uploadDateStr;
  uploadDateCell.title = uploadDateStr;
  
  // Create download date cell
  const downloadDateCell = document.createElement('td');
  downloadDateCell.textContent = downloadDateStr;
  downloadDateCell.title = downloadDateStr;
  
  // Add cells to row in order (Preview first, then ID, URL, etc)
  row.appendChild(previewCell);
  row.appendChild(idCell);
  row.appendChild(urlCell);
  row.appendChild(artistsCell);
  row.appendChild(sourceCell);
  row.appendChild(uploadDateCell);
  row.appendChild(downloadDateCell);
  
  // Add click handler to open in lightbox
  row.addEventListener('click', () => {
    // Collect all media from download rows (excluding empty rows)
    const table = document.getElementById('booru-panel-downloads');
    const downloadRows = Array.from(table.querySelectorAll('.booru-download-row'));
    
    // Build image list from local files in the downloads folder
    LightboxImages = downloadRows.map(rowEl => {
      const idCell = rowEl.querySelector('td:nth-child(2)');
      const urlCell = rowEl.querySelector('td:nth-child(3)');
      if (urlCell && idCell && urlCell.textContent && idCell.textContent) {
        const filename = getFilenameFromUrl(urlCell.textContent, idCell.textContent);
        return `http://localhost:3001/serve-local-file/${encodeURIComponent(filename)}`;
      }
      return null;
    }).filter(src => src !== null);
    
    // If we couldn't get local files, fall back to background image URLs
    if (LightboxImages.length === 0) {
      LightboxImages = downloadRows.map(rowEl => {
        const bgImage = rowEl.style.backgroundImage;
        if (bgImage) {
          // Extract URL from "url(...)" format
          const match = bgImage.match(/url\(['"]?([^'"]+)['"]?\)/);
          return match ? match[1] : null;
        }
        return null;
      }).filter(src => src !== null);
    }
    
    // Find the index of the clicked row
    const clickedIndex = downloadRows.indexOf(row);
    LightboxIndex = Math.max(0, clickedIndex);
    
    lightboxModal.classList.add('active');
    showLightboxImage(LightboxIndex);
  });

  const existingRowsCount = table.querySelectorAll('.booru-download-row').length;
  let emptyRowsToAdd = Math.max(0, 5 - existingRowsCount);

  document.querySelectorAll('.booru-panel-downloads tr.booru-empty-row').forEach(tr => {
    tr.remove();
  });
  
  // Always insert at the top (right after header), pushing everything else down
  // Insert before the first child after the header (index 1)
  if (table.children.length > 1) {
    // Insert before the second child (pushing existing rows down)
    table.insertBefore(row, table.children[1]);
  } else {
    // Only header exists, append the new row
    table.appendChild(row);
  }

  for (let i = 1; i < emptyRowsToAdd; i++) {
    const emptyRow = document.createElement('tr');
    emptyRow.className = 'booru-empty-row';
    for (let j = 0; j < 7; j++) {
      const emptyCell = document.createElement('td');
      emptyRow.appendChild(emptyCell);
    }
    table.appendChild(emptyRow);
  }
}

// Initialize panel drag after a short delay to ensure DOM is fully ready
setTimeout(() => {
  if (document.getElementById('booru-panel-toggle')) {
    setupBooruPanelDrag();
    initDownloadsPanelEmptyState();
  }
  if (document.getElementById('sidebar-collapse-drag')) {
    setupSidebarCollapseDrag();
  }
}, 100);

// Log when the user leaves the app window
window.addEventListener('blur', () => {
  // Cancel any pending scraper detail timers
  if (window.booruLastHoveredElement && window.booruLastHoveredElement._scraperDetailDelayTimer) {
    clearTimeout(window.booruLastHoveredElement._scraperDetailDelayTimer);
    window.booruLastHoveredElement._scraperDetailDelayTimer = null;
  }
  
  previewFrozen = false;
  booruHoverPreview.classList.remove('frozen');
  booruHoverPreview.classList.remove('active');
  pauseAllPreviewVideos()
});

let hidePreviewTimeout = null;

document.addEventListener('mouseleave', () => {
  // Cancel any pending scraper detail timers
  if (window.booruLastHoveredElement && window.booruLastHoveredElement._scraperDetailDelayTimer) {
    clearTimeout(window.booruLastHoveredElement._scraperDetailDelayTimer);
    window.booruLastHoveredElement._scraperDetailDelayTimer = null;
  }
  
  hidePreviewTimeout = setTimeout(() => {
    if (booruHoverPreview.classList.contains('active')) {
      if (!booruHoverPreview.classList.contains('frozen')) {
        booruHoverPreview.classList.remove('active');
        pauseAllPreviewVideos()
      }
    }
  }, 100);
});
document.addEventListener('mouseenter', () => {
  if (hidePreviewTimeout) {
    clearTimeout(hidePreviewTimeout);
    hidePreviewTimeout = null;
  }
});


// Get DOM elements
const booruSourceSelect = document.getElementById('booru-source-select');
const booruSettingsBtn = document.getElementById('booru-settings-btn');
const apiSettingsModal = document.getElementById('api-settings-modal');
const closeApiModalBtn = document.getElementById('close-api-modal');
const apiKeyInput = document.getElementById('api-key-input');
const userIdInput = document.getElementById('user-id-input');
const sourceAuthUserIdInput = document.getElementById('source-auth-userId');
const sourceAuthApiKeyInput = document.getElementById('source-auth-apiKey');
const saveApiCredentialsBtn = document.getElementById('save-api-credentials-btn');
const reloadBooruBtn = document.getElementById('reload-booru-btn');
const aiFilterToggleBtn = document.getElementById('ai-filter-toggle');
const galleryQualityToggleBtn = document.getElementById('gallery-quality-toggle');
let booruGallery = document.getElementById('booru-gallery');
const booruSortSelect = document.getElementById('booru-sort-select');
const booruLimitInput = document.getElementById('booru-limit-input');
const booruContent = document.getElementById('booru-content');
const booruLoading = document.getElementById('booru-loading');
const booruTotalCount = document.getElementById('booru-total-count');

// Global booru state - use window properties for tab persistence
let booruPaginationToken = null;
let isLoadingBooru = false;
let aiFilterEnabled = false; // AI filter OFF by default
let animateGifs = false; // GIF animation OFF by default (show first frame only)
let maxRecommendedTags = 20;
let activeDownloadsSidebarTab = 'analytics'; // or 'mosaic' or 'export'
let homepageIsFetching = false;

// Gallery quality state
let showHighQualityGallery = false;
let qualityLoadingTimeouts = []; // Track ongoing quality loading operations
let pendingHQLoadsByPostId = {}; // Map post IDs to their pending HQ loading timeout IDs
let galleryQualityLoadBatch = 0;

// HQ image loading counter for the toast counter element
let _hqLoadingCount = 0;
let _hqTotalBytes = 0;
let _hqTotalBytesInitial = 0; // Track total bytes needed across all downloads for progress calculation
let _hqBytesRemaining = new Map(); // Track remaining bytes per download task

let LoadingCounterTimeout = null;

// Abort pending HQ loading for a specific post
function abortPendingHQLoad(postId) {
  if (pendingHQLoadsByPostId[postId]) {
    clearTimeout(pendingHQLoadsByPostId[postId]);
    const index = qualityLoadingTimeouts.indexOf(pendingHQLoadsByPostId[postId]);
    if (index > -1) {
      qualityLoadingTimeouts.splice(index, 1);
    }
    delete pendingHQLoadsByPostId[postId];
  }
}

// Tab-aware HQ cache tracking: Map of tabId -> Set of blob URLs
window._tabHQCacheMap = window._tabHQCacheMap || new Map();

// Post blob cache: Maps postId -> Blob object (prevents re-downloading HQ version)
window._postBlobCache = window._postBlobCache || new Map();

// Preview blob URLs: Maps postId -> blobUrl for preview display (prevents web re-fetch)
window._previewBlobUrls = window._previewBlobUrls || new Map();

// Register a high-quality blob URL with a tab for memory management
function registerTabHQCache(tabId, blobUrl) {
  if (!tabId || !blobUrl || !blobUrl.startsWith('blob:')) return;
  
  if (!window._tabHQCacheMap.has(tabId)) {
    window._tabHQCacheMap.set(tabId, new Set());
  }
  window._tabHQCacheMap.get(tabId).add(blobUrl);
}

// Clear all HQ cached blobs for a specific tab
function clearTabHQCache(tabId) {
  const cachedUrls = window._tabHQCacheMap.get(tabId);
  if (!cachedUrls) return;
  
  // Revoke all blob URLs for this tab
  for (const blobUrl of cachedUrls) {
    try {
      URL.revokeObjectURL(blobUrl);
    } catch (e) {
      console.error('Failed to revoke blob URL:', e);
    }
  }
  
  // Remove the tab from the map
  window._tabHQCacheMap.delete(tabId);
}

if (localStorage.getItem('downloadsSidebarSelectedTab')) {
  activeDownloadsSidebarTab = localStorage.getItem('downloadsSidebarSelectedTab');
}

let progressFillResetTimeout = null;

function updateHqLoadingCounter(delta, taskId = null, bytesProgress = null, initialBytes = null) {
  if (LoadingCounterTimeout) {
    clearTimeout(LoadingCounterTimeout);
    LoadingCounterTimeout = null;
  }
  
  // Handle per-task byte progress updates (real-time)
  if (taskId !== null && bytesProgress !== null) {
    _hqBytesRemaining.set(taskId, bytesProgress);
  }
  
  // Track initial bytes when a new download starts
  if (delta === 1 && initialBytes !== null && initialBytes > 0) {
    _hqTotalBytesInitial += initialBytes;
  }
  
  // Update count
  _hqLoadingCount = Math.max(0, _hqLoadingCount + delta);
  
  // Calculate total remaining bytes from all active downloads (every call for real-time updates)
  _hqTotalBytes = 0;
  _hqBytesRemaining.forEach(bytes => {
    _hqTotalBytes += bytes;
  });
  
  const el = document.getElementById('loading-toast-counter');
  const progressBar = document.getElementById('hq-loading-progress-bar');
  const progressFill = document.getElementById('hq-loading-progress-fill');
  
  if (!el) {
    console.warn('[updateHqLoadingCounter] Loading toast counter element not found!');
    return;
  }
  
  if (_hqLoadingCount === 0) {
    el.innerHTML = 'Loading: <b>0</b> posts <b class="hq-loading-mb">- MB</b>';
    LoadingCounterTimeout = setTimeout(() => {
      el.classList.add('hidden');
      if (progressBar) progressBar.classList.add('hidden');
      _hqBytesRemaining.clear();
      _hqTotalBytesInitial = 0;
      progressFillResetTimeout = setTimeout(() => {
        progressFill.style.width = '0%';
      }, 2000);
    }, 500);
    return;
  }
  
  const countLabel = `<b>${_hqLoadingCount}</b> post${_hqLoadingCount !== 1 ? 's' : ''}`;
  const mbLabel = _hqTotalBytes > 0 ? ` <b class="hq-loading-mb">${(_hqTotalBytes / (1024 * 1024)).toFixed(1)} MB</b>` : ' <b class="hq-loading-mb">- MB</b>';
  el.innerHTML = `Loading: ${countLabel}${mbLabel}`;
  el.classList.remove('hidden');
  
  // Update progress bar
  if (progressBar && progressFill) {
    progressBar.classList.remove('hidden');
    clearTimeout(progressFillResetTimeout);
    progressFillResetTimeout = null;
    if (_hqTotalBytesInitial > 0) {
      const bytesLoaded = _hqTotalBytesInitial - _hqTotalBytes;
      const progressPercent = Math.max(0, Math.min(100, (bytesLoaded / _hqTotalBytesInitial) * 100));
      progressFill.style.width = progressPercent + '%';
    } else {
      progressFill.style.width = '0%';
    }
  } else {
    console.warn('[updateHqLoadingCounter] Progress bar elements missing - progressBar:', !!progressBar, 'progressFill:', !!progressFill);
  }
}

// Load image with real-time progress tracking using fetch and ReadableStream
async function loadImageWithProgress(url, onProgress) {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    
    const totalBytes = parseInt(response.headers.get('content-length') || '0', 10);
    
    let loadedBytes = 0;
    let hasReportedTotalBytes = false;
    
    const reader = response.body.getReader();
    const chunks = [];
    
    while (true) {
      const { done, value } = await reader.read();
      
      if (done) {
        break;
      }
      
      chunks.push(value);
      loadedBytes += value.length;
      
      // Report progress in real-time
      if (totalBytes > 0 && onProgress) {
        const percentage = Math.round((loadedBytes / totalBytes) * 100);
        // On first callback, pass totalBytes as third parameter
        if (!hasReportedTotalBytes) {
          onProgress(percentage, 'Downloading', totalBytes);
          hasReportedTotalBytes = true;
        } else {
          onProgress(percentage, 'Downloading');
        }
      }
    }
    
    // Combine chunks into blob
    const blob = new Blob(chunks, { type: response.headers.get('content-type') });
    return { blob, totalBytes };
  } catch (error) {
    console.error('[loadImageWithProgress] Error loading image with progress:', error);
    throw error;
  }
}

// Download management
// Download management
window.downloadFolder = window.downloadFolder || null;

// Download queue + retry manager
window.downloadConcurrency = window.downloadConcurrency || 3; // default (can be overridden by settings)
const downloadQueue = {
  _queue: [],
  _active: 0,
  enqueue(task) {
    return new Promise((resolve, reject) => {
      this._queue.push({ task, resolve, reject, isHQLoad: task._isHQLoad || false });
      this._process();
    });
  },
  async _process() {
    const concurrency = parseInt(window.downloadConcurrency, 10) || 3;
    while (this._active < concurrency && this._queue.length > 0) {
      const item = this._queue.shift();
      this._active++;
      (async () => {
        try {
          if (item.isHQLoad) {
            // Preview-only HQ load (hover) - execute task directly without download wrapper
            const res = await item.task();
            item.resolve(res);
          } else {
            // Download task - includes HQ loading if needed via loadAndDownloadPost
            const res = await loadAndDownloadPost(item.task);
            item.resolve(res);
          }
        } catch (err) {
          item.reject(err);
        } finally {
          // Clear download-in-progress flag from media element (only for downloads, not HQ loads)
          if (!item.isHQLoad && item.task.postDiv) {
            const mediaElement = item.task.postDiv.querySelector('img, video');
            if (mediaElement) {
              mediaElement.dataset.downloadInProgress = 'false';
            }
          }
          this._active--;
          // process next
          setTimeout(() => this._process(), 0);
        }
      })();
    }
  }
};

// Unified load + download routine: combines HQ loading and downloading into one atomic operation
async function loadAndDownloadPost(task) {
  // Check if we already have a cached blob for this post
  let blobData = task.blobData || window._postBlobCache?.get(String(task.postId));
  
  // Detect if this is a video file (check media element or URL)
  const mediaElement = task.postDiv?.querySelector('img, video');
  const isVideo = mediaElement?.tagName === 'VIDEO' || 
                  (task.imageUrl && /\.(mp4|webm|mov|avi|mkv)$/i.test(task.imageUrl));
  
  // For videos, skip HQ loading phase and go straight to server download with progress polling
  // This maintains streaming behavior and proper progress tracking via server
  if (!isVideo && !blobData) {
    if (mediaElement) {
      let taskId = `download-${task.postId || Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      let hasInitializedProgress = false;
      
      try {
        // Report loading state
        if (task.toast) task.toast.update(0, 'Downloading');
        
        // Fetch high-quality image
        const imageUrl = mediaElement.dataset.imageUrl || task.imageUrl;
        const proxyImageUrl = getImageUrl(imageUrl);
        
        // Attempt HEAD probe to get content length
        let contentLength = 0;
        try {
          if (proxyImageUrl && !proxyImageUrl.startsWith('data:') && !proxyImageUrl.includes('blob:') && !proxyImageUrl.includes('localhost')) {
            const headResp = await proxyFetch(proxyImageUrl, { method: 'HEAD', silent: true });
            if (headResp && (headResp.ok || headResp.status === 302)) {
              const proxyContentLength = headResp.headers.get('X-Proxy-Content-Length');
              contentLength = parseInt(proxyContentLength || headResp.headers.get('Content-Length') || '0', 10);
            }
          }
        } catch (e) {
          // HEAD probe optional - continue without it
        }
        
        // Load the HQ image with progress tracking
        const imageLoadResult = await loadImageWithProgress(proxyImageUrl, (percentage, status, totalBytes) => {
          // Note: percentage is the actual percentage (0-100), status is 'Loading HQ'
          // totalBytes is provided only on the first call
          
          // Call setSize on first callback (when totalBytes is available)
          if (totalBytes && task.toast) {
            task.toast.setSize(totalBytes);
          }
          
          // Map HQ loading progress (0-100%) to 0-99% of total download progress
          // (leaving 99-100% for the blob save)
          const hqProgress = Math.round(percentage * 0.99);
          
          // Update toast with HQ load progress (only update percentage, not size)
          if (task.toast) {
            task.toast.update(hqProgress, 'Downloading');
          }
        });
        
        // Extract blob from result
        blobData = imageLoadResult?.blob || imageLoadResult;
        
        // Cache the loaded blob for future downloads
        if (blobData && task.postId) {
          if (!window._postBlobCache) window._postBlobCache = new Map();
          window._postBlobCache.set(String(task.postId), blobData);
          
          // Create blob URL and store in mediaElement
          if (mediaElement) {
            try {
              const blobUrl = URL.createObjectURL(blobData);
              mediaElement.dataset.currentQualityUrl = blobUrl;
              mediaElement.dataset.highQualityUrl = blobUrl;
            } catch (e) {
              console.warn('Failed to create blob URL:', e);
            }
          }
        }
        
        // Clean up progress tracking after HQ load completes
        if (hasInitializedProgress) {
          updateHqLoadingCounter(-1, taskId);
        }
      } catch (err) {
        console.error('[loadAndDownloadPost] Failed to load HQ image:', err);
        // Clean up progress tracking on error
        if (hasInitializedProgress) {
          updateHqLoadingCounter(-1, taskId);
        }
        throw new Error(`Try reloading the gallery with the reload-button...`);
      }
    }
  }
  
  // Now download using the loaded blob or original URL
  if (blobData) {
    task.blobData = blobData;
  }
  
  // Execute download with retries
  const downloadResult = await runDownloadWithRetries(task, 3, (pct, status) => {
    // Update toast with progress (already works perfectly)
    if (task.toast) task.toast.update(pct, status);
    
    // Gallery progress bar is now updated by the toast.update() call above
    // (see createDownloadToast in index.js - update function also updates the gallery progress)
  });
  
  // Clean up HQ progress tracking properties after download completes
  if (mediaElement) {
    // Mark as high-quality loaded and downloaded
    mediaElement.dataset.highQualityLoaded = "true";
    
    // Set the mediaElement's src to display the high-quality blob URL
    if (mediaElement.dataset.highQualityUrl) {
      try {
        mediaElement.src = mediaElement.dataset.highQualityUrl;
      } catch (e) {
        console.warn('Failed to set mediaElement src to high-quality URL:', e);
      }
    }
    
    // Update preview image if it's currently showing this post
    if (mediaElement.dataset.currentQualityUrl) {
      try {
        const previewImg = booruPreviewMediaContainer?.querySelector('img');
        if (previewImg) {
          const previewPostId = previewImg.dataset.postId;
          const previewPostSource = previewImg.dataset.postSource;
          const galleryPostId = task.postDiv?.dataset.postId;
          const galleryPostSource = task.postDiv?.dataset.postSource;
          
          // If preview is showing this post, update its src to the quality blob URL
          if (previewPostId === galleryPostId && previewPostSource === galleryPostSource) {
            previewImg.src = mediaElement.dataset.currentQualityUrl;
            previewImg.alt = 'Preview (High Quality)';
          }
        }
      } catch (e) {
        console.warn('Failed to update preview image src:', e);
      }
    }
    
    // Clean up progress tracking
    delete mediaElement.dataset.hqLoadProgress;
    delete mediaElement.dataset.hqLoadedBytes;
    delete mediaElement.dataset.hqTotalBytes;
  }
  
  // Update existing_count in downloaded_artists table when post is downloaded
  if (downloadResult && downloadResult.success && task.post && task.post.artists && task.post.artists.length > 0) {
    const postArtist = Array.isArray(task.post.artists) ? task.post.artists[0] : task.post.artists;
    const totalArtistPosts = window.totalResultCount || window.totalCount || 0;
    
    // Make API call to update existing_count for this artist
    if (postArtist && totalArtistPosts > 0) {
      try {
        const response = await fetch('http://localhost:3001/api/db/artists/existing-count', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ artist: postArtist, existingCount: totalArtistPosts })
        });
        if (!response.ok) {
          console.warn('[loadAndDownloadPost] Failed to update existing_count:', await response.text());
        }
      } catch (err) {
        console.warn('[loadAndDownloadPost] Error updating existing_count:', err);
      }
    }
  }
  
  return downloadResult;
}

// Scraper post detail fetching queue - async background scraping of post details
window.scraperDetailConcurrency = window.scraperDetailConcurrency || 2;
const scraperDetailQueue = {
  _queue: [],
  _active: 0,
  _processing: false,
  enqueue(postId, sourceId) {
    return new Promise((resolve, reject) => {
      if (!this._queue.some(item => item.postId === postId && item.sourceId === sourceId)) {
        this._queue.push({ postId, sourceId, resolve, reject });
        this._process();
      } else {
        resolve();
      }
    });
  },
  async _process() {
    if (this._processing) return;
    this._processing = true;
    
    const concurrency = parseInt(window.scraperDetailConcurrency, 10) || 2;
    while (this._active < concurrency && this._queue.length > 0) {
      const item = this._queue.shift();
      this._active++;
      (async () => {
        try {
          await fetchScraperPostDetails(item.postId, item.sourceId, false);
          item.resolve();
        } catch (err) {
          item.reject(err);
        } finally {
          this._active--;
          setTimeout(() => this._process(), 0);
        }
      })();
    }
    
    this._processing = false;
  }
};

async function runDownloadWithRetries(task, maxAttempts = 3, onProgress) {
  let lastError = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      // perform download (server request)
      
      // Check if we have a cached blob to use instead of web fetch
      if (task.blobData && typeof task.blobData.arrayBuffer === 'function') {
        // Use cached blob - convert to ArrayBuffer and stream to server
        
        const arrayBuffer = await task.blobData.arrayBuffer();
        const taskId = `dl-blob-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        
        // Set file size immediately since we know it from the blob
        task.totalBytes = task.blobData.size;
        if (task.toast && task.toast.setSize) {
          task.toast.setSize(task.blobData.size);
        }
        
        // Send blob via fetch to /download-from-blob endpoint
        try {
          const resp = await fetch('http://localhost:3001/download-from-blob', {
            method: 'POST',
            body: arrayBuffer,
            headers: {
              'X-Filename': task.filename,
              'X-TaskId': taskId,
              'Content-Type': 'application/octet-stream'
            }
          });
          
          const data = await resp.json();
          if (data && data.success) {
            // Report progress in the 99-100% range (HQ was 0-99%)
            if (onProgress) onProgress(99, 'Saving blob');
            await new Promise(r => setTimeout(r, 100)); // Brief delay for visual feedback
            if (onProgress) onProgress(100, 'Saved');
            return data;
          } else {
            throw new Error(data && data.error ? data.error : 'Blob upload failed');
          }
        } catch (err) {
          // Blob upload failed - fall through to normal download retry
          if (onProgress) onProgress(50, 'Blob upload failed, retrying normal download');
          lastError = err;
          continue;
        }
      }
      
      // include current source headers if available
      let extra = {};
      if (typeof booruSourcesManager !== 'undefined' && booruSourcesManager) {
        const cfg = booruSourcesManager.getSource(window.currentBooruSource);
        if (cfg) {
          if (cfg.userAgent) extra.userAgent = cfg.userAgent;
          if (cfg.cookies) extra.cookies = cfg.cookies;
        }
      }
      
      // Generate unique taskId for progress tracking
      const taskId = `dl-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      
      // Start the download and get a promise
      const downloadPromise = fetch('http://localhost:3001/download-booru-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageUrl: task.imageUrl, filename: task.filename, taskId, ...extra })
      });
      
      // Start polling for progress in the background
      let pollInterval = null;
      let isComplete = false;
      let lastReportedProgress = 0;
      let lastStatus = null;
      
      const startProgressPolling = async () => {
        return new Promise((resolve) => {
          pollInterval = setInterval(async () => {
            if (isComplete) {
              clearInterval(pollInterval);
              resolve();
              return;
            }
            
            try {
              const progressResp = await fetch(`http://localhost:3001/download-progress/${taskId}`);
              if (progressResp.ok) {
                const progressData = await progressResp.json();
                if (progressData.success) {
                  // Always store totalBytes if available (for coin animation)
                  if (progressData.totalBytes) {
                    task.totalBytes = progressData.totalBytes;
                    // Update toast with file size
                    if (task.toast && task.toast.setSize) {
                      task.toast.setSize(progressData.totalBytes);
                    }
                  }
                  // When transitioning from Starting to Downloading, reset progress to 0
                  if (lastStatus !== 'Downloading' && progressData.status === 'Downloading') {
                    lastReportedProgress = 0;
                    if (onProgress) onProgress(0, 'Downloading');
                    // Set file size on toast if available
                    if (task.toast && task.toast.setSize && progressData.totalBytes) {
                      task.toast.setSize(progressData.totalBytes);
                    }
                    lastStatus = 'Downloading';
                  } else if (progressData.percentage > lastReportedProgress) {
                    lastReportedProgress = progressData.percentage;
                    // Map percentage to 1-99 range (leave 100 for completion)
                    const mappedProgress = Math.min(99, Math.max(1, progressData.percentage));
                    if (onProgress) onProgress(mappedProgress, progressData.status || 'Downloading');
                    lastStatus = progressData.status;
                  }
                }
              }
            } catch (e) {
              // Polling failed - continue anyway
            }
          }, 350); // Poll every 350ms to reduce resource usage with multiple concurrent downloads
        });
      };
      
      // Start polling
      const pollPromise = startProgressPolling();
      
      // Wait for download
      const resp = await downloadPromise;
      const data = await resp.json();
      
      // Mark complete to stop polling
      isComplete = true;
      await pollPromise;
      
      if (data && data.success) {
        if (onProgress) onProgress(100, 'Saved');
        return data;
      } else {
        throw new Error(data && data.error ? data.error : 'Unknown server error');
      }
    } catch (err) {
      lastError = err;
      // If there are more attempts left, show failed status and wait 1s before retrying
      if (attempt < maxAttempts) {
        if (onProgress) onProgress(Math.min(80, 20 + attempt * 20), `Failed — retrying in 3s (attempt ${attempt})`);
        await new Promise(r => setTimeout(r, 3000));
        // continue to next attempt
      } else {
        // final failure - update progress/status and exit loop
        if (onProgress) onProgress(100, 'Failed');
      }
    }
  }
  throw lastError;
}

// Expose for testing
window._downloadQueue = downloadQueue;
window._scraperDetailQueue = scraperDetailQueue;

// Initialize window properties if not exists
window.booruPosts = window.booruPosts || [];
window.hasMoreResults = window.hasMoreResults !== undefined ? window.hasMoreResults : true;
window.totalResultCount = window.totalResultCount || null;

// Per-tab thumbnail cache to avoid reloading thumbnails when switching between booru tabs
window._booruThumbnailCache = window._booruThumbnailCache || {};
function getTabThumbnailCache(tabId) {
  if (!tabId) return null;
  window._booruThumbnailCache = window._booruThumbnailCache || {};
  if (!window._booruThumbnailCache[tabId]) {
    window._booruThumbnailCache[tabId] = new Map();
  }
  return window._booruThumbnailCache[tabId];
}
function getCachedThumbnailUrl(tabId, url) {
  const cache = getTabThumbnailCache(tabId);
  return cache ? cache.get(url) : null;
}
function clearThumbnailCacheForTab(tabId) {
  const cache = window._booruThumbnailCache?.[tabId];
  if (!cache) return;
  for (const objectUrl of cache.values()) {
    try { URL.revokeObjectURL(objectUrl); } catch (e) {}
  }
  delete window._booruThumbnailCache[tabId];
  deleteThumbnailCacheForTab(tabId).catch(() => {});
}

const THUMBNAIL_CACHE_DB_NAME = 'booru-thumbnail-cache-db';
const THUMBNAIL_CACHE_STORE_NAME = 'thumbnails';
let _thumbnailCacheDbPromise = null;

function openThumbnailCacheDb() {
  if (_thumbnailCacheDbPromise) return _thumbnailCacheDbPromise;
  _thumbnailCacheDbPromise = new Promise((resolve, reject) => {
    const request = window.indexedDB.open(THUMBNAIL_CACHE_DB_NAME, 1);
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(THUMBNAIL_CACHE_STORE_NAME)) {
        const store = db.createObjectStore(THUMBNAIL_CACHE_STORE_NAME, { keyPath: 'id' });
        store.createIndex('tabId', 'tabId', { unique: false });
        store.createIndex('cacheKey', 'cacheKey', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return _thumbnailCacheDbPromise;
}

async function getThumbnailCacheStore(mode = 'readonly') {
  const db = await openThumbnailCacheDb();
  const tx = db.transaction(THUMBNAIL_CACHE_STORE_NAME, mode);
  return tx.objectStore(THUMBNAIL_CACHE_STORE_NAME);
}

async function restoreThumbnailCacheForTab(tabId) {
  if (!tabId) return;
  const cache = getTabThumbnailCache(tabId);
  if (!cache) return;
  try {
    const store = await getThumbnailCacheStore('readonly');
    return new Promise((resolve, reject) => {
      const records = [];
      const request = store.index('tabId').openCursor(IDBKeyRange.only(tabId));
      request.onsuccess = (event) => {
        const cursor = event.target.result;
        if (!cursor) {
          // Transaction is complete, now convert blobs to data URLs
          const conversionPromises = records.map(record => {
            return new Promise((resolve) => {
              if (record && record.cacheKey && record.blob) {
                const reader = new FileReader();
                reader.onload = () => {
                  cache.set(record.cacheKey, reader.result);
                  resolve();
                };
                reader.onerror = () => resolve();
                reader.readAsDataURL(record.blob);
              } else {
                resolve();
              }
            });
          });
          Promise.all(conversionPromises).then(() => resolve()).catch(() => resolve());
          return;
        }
        records.push(cursor.value);
        cursor.continue();
      };
      request.onerror = () => reject(request.error);
    });
  } catch (e) {
    console.warn('Thumbnail cache restore failed:', e);
  }
}

async function persistThumbnailCacheEntry(tabId, cacheKey, blob) {
  if (!tabId || !cacheKey || !blob) return;
  try {
    const store = await getThumbnailCacheStore('readwrite');
    const id = `${tabId}|${cacheKey}`;
    return new Promise((resolve, reject) => {
      const req = store.put({ id, tabId, cacheKey, blob });
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (e) {
    console.warn('Thumbnail cache save failed:', e);
  }
}

async function deleteThumbnailCacheForTab(tabId) {
  if (!tabId) return;
  try {
    const store = await getThumbnailCacheStore('readwrite');
    return new Promise((resolve, reject) => {
      const request = store.index('tabId').openCursor(IDBKeyRange.only(tabId));
      request.onsuccess = (event) => {
        const cursor = event.target.result;
        if (!cursor) {
          resolve();
          return;
        }
        store.delete(cursor.primaryKey);
        cursor.continue();
      };
      request.onerror = () => reject(request.error);
    });
  } catch (e) {
    console.warn('Thumbnail cache delete failed:', e);
  }
}

async function cacheThumbnailBlobForTab(tabId, originalUrl, cacheKey = null) {
  if (!tabId || !originalUrl || originalUrl.includes('?url=Unknown')) return null;
  const cache = getTabThumbnailCache(tabId);
  if (!cache) return null;
  const key = cacheKey || originalUrl;
  if (key.includes('?url=Unknown')) return null;
  if (cache.has(key)) return cache.get(key);

  try {
    const response = await fetch(originalUrl, { cache: 'force-cache' });
    if (!response.ok) return null;
    const blob = await response.blob();
    // Use data URL instead of blob URL to avoid CSP issues
    const reader = new FileReader();
    return new Promise((resolve) => {
      reader.onload = () => {
        const dataUrl = reader.result;
        cache.set(key, dataUrl);
        persistThumbnailCacheEntry(tabId, key, blob).catch(() => {});
        resolve(dataUrl);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch (err) {
    return null;
  }
}

function logBooruThumbnailCacheCounts() {
  const cache = window._booruThumbnailCache || {};
  const tabIds = Object.keys(cache);
  let total = 0;
  const tabCounts = tabIds.map((tabId) => {
    const count = cache[tabId]?.size || 0;
    total += count;
    return { tabId, count };
  });
  console.log(`Booru thumbnail cache: ${total} item(s) across ${tabCounts.length} tab(s)`, tabCounts);
  return { total, tabCounts };
}
window.logBooruThumbnailCacheCounts = logBooruThumbnailCacheCounts;
window.clearThumbnailCacheForTab = clearThumbnailCacheForTab;

// Pagination token getter/setter for tab persistence
function getPaginationToken() {
  return booruPaginationToken;
}

function savePaginationToken() {
  return booruPaginationToken;
}

function restorePaginationToken(token) {
  booruPaginationToken = token;
}

window.getPaginationToken = getPaginationToken;
window.savePaginationToken = savePaginationToken;
window.restorePaginationToken = restorePaginationToken;

// Tag suggestions
window.tagSuggestions = {};

// Constant blacklist tags (filtered when aiFilterEnabled is true)
const CONSTANT_BLACKLIST = ['ai_generated', 'ai', 'ai_assisted'];

// Abort controller for cancelling ongoing requests
let currentAbortController = null;

// Returns a human-friendly message like "Proxy may be down (host:port)" when the proxy is
// active and the error looks like a proxy connectivity failure; returns null otherwise.
function getProxyDownHint(status, rawMessage) {
  let settings;
  try { settings = JSON.parse(localStorage.getItem('proxySettings') || '{}'); } catch (e) { return null; }
  const msg = String(rawMessage || '');
  const isCfBlock = status === 403 && (msg.includes('Cloudflare') || msg.toLowerCase().includes('cloudflare'));
  if (isCfBlock) {
    return `Cloudflare is blocking image requests from this source. Open Settings → Booru Sources, edit the source and paste your browser cookies.`;
  }
  if (!settings.active || !settings.host || !settings.port) return null;
  const looksLikeConnectError =
    status === 502 ||
    /\b502\b/.test(msg) ||
    /ECONNREFUSED|ETIMEDOUT|ENOTFOUND|ECONNRESET|EHOSTUNREACH|socket hang up|tunneling socket|tunnel/i.test(msg);
  if (!looksLikeConnectError) return null;
  return `Proxy may be down (${settings.host}:${settings.port})`;
}

// Proxy fetch helper - always routes through server to avoid CORS issues
// The proxy setting controls which proxy the server uses, not whether to go through server
async function proxyFetch(url, options = {}) {
  const silent = !!options.silent;
  // Always route through server endpoint on port 3001 to avoid CORS issues
  // The server will apply the configured proxy if it's enabled
  try {
    // ensure headers object exists
    const headers = Object.assign({}, options.headers || {});

    // add cookies and user-agent from current source configuration if appropriate
    try {
      const currentSourceId = window.currentBooruSource;
      if (currentSourceId && typeof booruSourcesManager !== 'undefined') {
        const src = booruSourcesManager.getSource(currentSourceId);
        if (src) {
          // cookie header
          if (src.cookies) {
            try {
              const u = new URL(url);
              const base = src.apiUrl || src.baseUrl;
              if (base) {
                const host = new URL(base).hostname;
                if (u.hostname.includes(host)) {
                  headers['Cookie'] = src.cookies;
                }
              }
            } catch (e) {
              // ignore malformed URL
            }
          }
          // user-agent header
          if (src.userAgent && !headers['User-Agent'] && !headers['user-agent']) {
            headers['User-Agent'] = src.userAgent;
          }
        }
      }
    } catch (e) {
      console.warn('proxyFetch header injection failed', e);
    }

    const response = await fetch('http://localhost:3001/api/proxy-fetch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: url,
        method: options.method || 'GET',
        headers: headers,
        body: options.body
      })
    });
    return response;
  } catch (e) {
    if (!silent) {
      console.error('Error in proxyFetch:', e);
      showToast('Network error: ' + e.message, 'error');
    }
    throw e;
  }
}

// Detect CAPTCHA HTML in responses
function isCaptchaPage(html) {
  if (!html) return false;
  return /Please enter the CAPTCHA to continue to rule34\.xxx/i.test(html) || /captcha/i.test(html);
}

// Video volume/mute persistence
const VIDEO_VOLUME_KEY = 'booruVideoVolume';
function applyVideoVolume(videoEl) {
  try {
    const saved = JSON.parse(localStorage.getItem(VIDEO_VOLUME_KEY) || 'null');
    if (saved) {
      videoEl.volume = typeof saved.volume === 'number' ? saved.volume : 1;
      videoEl.muted = !!saved.muted;
    }
  } catch (e) { /* ignore corrupt storage */ }
  videoEl.addEventListener('volumechange', () => {
    try {
      localStorage.setItem(VIDEO_VOLUME_KEY, JSON.stringify({ volume: videoEl.volume, muted: videoEl.muted }));
    } catch (e) { /* ignore */ }
  });
}

// Get image URL - routes through proxy if enabled (but not for local files)
function getImageUrl(imageUrl) {
  if (!imageUrl) return '';
  // Never proxy localhost URLs - they're local files
  if (imageUrl.includes('localhost') || imageUrl.includes('127.0.0.1')) {
    return imageUrl;
  }
  // Never proxy data URLs - they're already embedded and would create huge header sizes
  if (imageUrl.startsWith('data:')) {
    return imageUrl;
  }
  
  const proxySettings = localStorage.getItem('proxySettings');
  if (proxySettings) {
    try {
      const settings = JSON.parse(proxySettings);
      if (settings.active && settings.host && settings.port) {
        // Return proxied URL pointing to port 3001
        return `http://localhost:3001/proxy-image?url=${encodeURIComponent(imageUrl)}`;
      }
    } catch (e) {
      console.error('Error checking proxy settings for image:', e);
      showToast('Error checking proxy settings: ' + e.message, 'error');
    }
  }
  
  // For external HTTPS URLs (even with proxy disabled), route through proxy-image endpoint
  // to ensure proper Referer headers are sent (prevents hotlink protection redirects)
  try {
    const urlObj = new URL(imageUrl);
    if (urlObj.protocol === 'https:' && !urlObj.hostname.includes('localhost')) {
      return `http://localhost:3001/proxy-image?url=${encodeURIComponent(imageUrl)}`;
    }
  } catch (e) {
    // Invalid URL, just return as-is
  }
  
  // Return direct URL if proxy is not enabled and URL is safe (HTTP or local)
  return imageUrl;
}

// Global listener for image load errors so we can toast proxy failures
// using capturing phase to catch errors before jQuery swallows them
document.addEventListener('error', event => {
  const el = event.target;
  if (el && el.tagName === 'IMG') {
    //only use proxy if src does not contain "data%3Aimage" (already a data URL) or "url=Unknown" (placeholder for failed proxy)

    const src = el.src || '';
    if (src.includes('/proxy-image?') && !src.includes('data%3Aimage') && !src.includes('url=Unknown')) {
      // try fetching same URL to extract JSON error details
      fetch(src)
        .then(r => {
          const status = r.status;
          return r.json().catch(() => ({})).then(data => ({ status, data }));
        })
        .catch(() => {
          showToast('Image failed to load (proxy)', 'error');
        });
    } else {
      return; // not a proxied image, ignore
    }
  }
}, true);

// Download helper functions
function getPostMediaType(post) {
  // Determine media type (image, gif, or video) from post imageUrl
  if (!post || !post.imageUrl) return 'image';
  
  const url = post.imageUrl.toLowerCase();
  if (url.includes('.mp4') || url.includes('.webm') || url.includes('.ogv') || 
      url.includes('.mov') || url.includes('.avi') || url.includes('.flv') || url.includes('.mkv')) {
    return 'video';
  } else if (url.includes('.gif')) {
    return 'gif';
  }
  return 'image';
}

function getMediaTypeFilterState() {
  // Get saved media type filter state from localStorage
  try {
    const saved = localStorage.getItem('downloadsMediaTypeFilter');
    if (saved) {
      return JSON.parse(saved);
    }
  } catch (e) {
    console.error('Error loading media type filter state:', e);
  }
  // Default: all types enabled
  return { image: true, gif: true, video: true };
}

function setMediaTypeFilterState(state) {
  // Save media type filter state to localStorage
  try {
    localStorage.setItem('downloadsMediaTypeFilter', JSON.stringify(state));
  } catch (e) {
    console.error('Error saving media type filter state:', e);
  }
}

function getFilenameFromUrl(url, postId) {
  try {
    const urlObj = new URL(url);
    let filename = urlObj.pathname.split('/').pop();
    
    // If no extension found or filename is empty, create one
    if (!filename || !filename.includes('.')) {
      const ext = url.toLowerCase().endsWith('.mp4') || url.includes('.mp4?') ? '.mp4' :
                  url.toLowerCase().endsWith('.webm') || url.includes('.webm?') ? '.webm' :
                  url.toLowerCase().endsWith('.gif') || url.includes('.gif?') ? '.gif' :
                  '.jpg';
      filename = `${postId || Date.now()}${ext}`;
    }
    
    return filename;
  } catch (e) {
    return `${postId || Date.now()}.jpg`;
  }
}

// derive a simple key from a booru URL by stripping extension and non-hash prefixes
function getImageKey(url) {
  try {
    const u = new URL(url);
    let seg = u.pathname.split('/').pop() || '';
    seg = seg.replace(/\?.*$/, ''); // remove query
    seg = seg.replace(/\.[^.]+$/, ''); // drop extension
    // look for trailing hex/hash of at least 8 chars
    const m = seg.match(/([0-9a-f]{8,})$/i);
    return m ? m[1] : seg;
  } catch (e) {
    // not a valid URL, fall back to basic cleanup
    let s = url.split('/').pop() || url;
    s = s.replace(/\?.*$/, '').replace(/\.[^.]+$/, '');
    const m = s.match(/([0-9a-f]{8,})$/i);
    return m ? m[1] : s;
  }
}

async function checkDownloadedImages() {
  // Wait for download folder to be loaded if it's still loading
  if (!window.downloadFolder && !window.downloadFolderChecked) {
    // Wait a bit for the folder to load, then try again
    await new Promise(resolve => setTimeout(resolve, 200));
    if (!window.downloadFolder) return; // Still not loaded, give up
  }
  if (!window.downloadFolder) return;
  
  const filenames = window.booruPosts.map(post => getFilenameFromUrl(post.imageUrl, post.id));
  const keys = window.booruPosts.map(post => getImageKey(post.imageUrl));
  
  try {
    const response = await fetch('http://localhost:3001/check-downloaded-images', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filenames, keys })
    });
    
    const data = await response.json();
    
    // Update UI for downloaded images
    const imageItems = document.querySelectorAll('.booru-image-item');
    imageItems.forEach((item, index) => {
      const post = window.booruPosts[index];
      if (!post) return;
      
      const filename = getFilenameFromUrl(post.imageUrl, post.id);
      const key = getImageKey(post.imageUrl);
      const isDownloaded = data.downloaded[filename] || (data.keys && data.keys[key]);
      
      if (isDownloaded) {
        item.dataset.downloaded = 'true';
        const downloadBtn = item.querySelector('.booru-download-btn');
        if (downloadBtn) {
          downloadBtn.innerHTML = '<i class="fas fa-times"></i>';
          downloadBtn.title = 'Delete';
        }
      }
    });
  } catch (error) {
    console.error('Failed to check downloaded images:', error);
    showToast('Failed to check downloaded images: ' + error.message, 'error');
  }
}

async function loadDownloadFolder() {
  try {
    const response = await fetch('http://localhost:3001/get-download-folder');
    const data = await response.json();
    if (data.folder) {
      window.downloadFolder = data.folder;
      window.downloadFolderChecked = true;
      updateDownloadFolderDisplay();
    } else {
      window.downloadFolderChecked = true;
    }
  } catch (error) {
    console.error('Failed to load download folder:', error);
    window.downloadFolderChecked = true;
    showToast('Failed to load download folder: ' + error.message, 'error');
  }
}

// Optimized single-pass aggregation with caching for analytics charts
function aggregateChartDataFast(posts) {
  if (!Array.isArray(posts)) posts = [];
  
  // Cache by post count to avoid redundant aggregation
  if (!window._analyticsCache) {
    window._analyticsCache = { data: null, postCount: 0 };
  }
  
  const cache = window._analyticsCache;
  if (cache.data && cache.postCount === posts.length) {
    return cache.data;
  }

  const activityCounts = {};
  const sourceArtistCounts = {};
  const fileTypeCounts = {};
  const artistTotals = {};
  const sourceTotals = {};
  const sourceSet = new Set();
  const artistSet = new Set();

  // Single pass through all posts
  for (const post of posts) {
    // Activity aggregation (by date)
    if (post.downloadedAt) {
      const dateObj = new Date(post.downloadedAt);
      const dateStr = dateObj.toLocaleDateString('en-US', { year: 'numeric', month: '2-digit', day: '2-digit' });
      activityCounts[dateStr] = (activityCounts[dateStr] || 0) + 1;
    }

    // Source & Artist aggregation
    const source = (post.source || 'Unknown').toString();
    const artist = Array.isArray(post.artist) ? post.artist.join(' ') : (post.artist || post.author || 'Unknown');
    
    sourceSet.add(source);
    artistSet.add(artist);
    
    if (!sourceArtistCounts[source]) sourceArtistCounts[source] = {};
    sourceArtistCounts[source][artist] = (sourceArtistCounts[source][artist] || 0) + 1;
    
    artistTotals[artist] = (artistTotals[artist] || 0) + 1;
    sourceTotals[source] = (sourceTotals[source] || 0) + 1;

    // File type aggregation (extract from URL without expensive new URL() constructor)
    if (post.imageUrl || post.originalImageUrl) {
      const url = (post.imageUrl || post.originalImageUrl).toLowerCase();
      const match = url.match(/\.([a-z0-9]{1,6})(?:[?#]|$)/i);
      const ext = match ? match[1].toLowerCase() : 'unknown';
      fileTypeCounts[ext] = (fileTypeCounts[ext] || 0) + 1;
    }
  }

  // Sort activity dates chronologically
  const sortedDates = Object.keys(activityCounts).sort((a, b) => {
    const [aM, aD, aY] = a.split('/').map(Number);
    const [bM, bD, bY] = b.split('/').map(Number);
    return new Date(aY, aM - 1, aD) - new Date(bY, bM - 1, bD);
  });

  // Sort sources and artists by frequency
  const sources = Array.from(sourceSet).sort((a, b) => (sourceTotals[b] || 0) - (sourceTotals[a] || 0));
  const artists = Array.from(artistSet).sort((a, b) => (artistTotals[b] || 0) - (artistTotals[a] || 0));

  // Sort file types by frequency
  const fileTypes = Object.keys(fileTypeCounts).sort((a, b) => fileTypeCounts[b] - fileTypeCounts[a]);

  const result = {
    activityData: {
      dates: sortedDates,
      counts: sortedDates.map(date => activityCounts[date])
    },
    statsData: {
      sources,
      artists,
      sourceArtistCounts,
      artistTotals,
      sourceTotals
    },
    fileTypeData: {
      types: fileTypes,
      counts: fileTypeCounts
    }
  };

  // Cache the result
  cache.data = result;
  cache.postCount = posts.length;

  return result;
}

function selectDownloadsSidebarTab(tab) {
  activeDownloadsSidebarTab = tab;
  localStorage.setItem('downloadsSidebarSelectedTab', tab);
  renderDownloadsSidebar();
}

function renderDownloadsSidebar() {
  const sidebar = document.getElementById('downloads-sidebar');
  if (!sidebar) return;

  sidebar.innerHTML = '';

  if (localStorage.getItem('downloadsSidebarCollapsed') === 'true') {
    sidebar.classList.add('collapsed');
  } else {
    sidebar.classList.remove('collapsed');
  }

  const toggleBtn = document.createElement('button');
  toggleBtn.className = 'sidebar-toggle-btn';
  toggleBtn.innerHTML = '<i class="fa-solid fa-angles-right"></i>';
  toggleBtn.title = 'Toggle Analytics';
  toggleBtn.addEventListener('click', () => {
    sidebar.classList.toggle('collapsed');
    try {
      const collapsed = sidebar.classList.contains('collapsed');
      localStorage.setItem('downloadsSidebarCollapsed', collapsed ? 'true' : 'false');
    } catch (e) { /* ignore */ }
  });
  sidebar.appendChild(toggleBtn);

  let analyticsActive = '';
  let mosaicActive = '';
  let exportActive = '';
  if (activeDownloadsSidebarTab === 'analytics') {
    analyticsActive = 'active';
  } else if (activeDownloadsSidebarTab === 'mosaic') {
    mosaicActive = 'active';
  } else if (activeDownloadsSidebarTab === 'export') {
    exportActive = 'active';
  }

  const navbarContainer = document.createElement('div');
  navbarContainer.className = 'sidebar-navbar-container';
  
  // Disable export in browser mode (no electron API)
  const isElectronMode = !!(window.electronAPI && window.electronAPI.copyFiles);
  const exportDisabled = isElectronMode ? '' : 'disabled';
  const exportStyle = isElectronMode ? '' : 'style="opacity: 0.5; cursor: not-allowed;"';
  const exportTitle = isElectronMode ? '' : 'title="Only available in Desktop mode"';
  
  navbarContainer.innerHTML = `<button id="downloads-sidebar-analytics-btn" onclick="selectDownloadsSidebarTab('analytics')" class="sidebar-nav-btn ${analyticsActive}">Analytics</button> <button id="downloads-sidebar-mosaic-btn" class="sidebar-nav-btn ${mosaicActive}" disabled style="opacity: 0.5; cursor: not-allowed;">Mosaic</button> <button id="downloads-sidebar-export-btn" onclick="selectDownloadsSidebarTab('export')" class="sidebar-nav-btn ${exportActive}" ${exportDisabled} ${exportStyle} ${exportTitle}>Export</button>`;
  sidebar.appendChild(navbarContainer);

  if (activeDownloadsSidebarTab === 'analytics') {
    renderDownloadsAnalytics(sidebar);
  } else if (activeDownloadsSidebarTab === 'mosaic') {
    renderDownloadsMosaic(sidebar);
  } else if (activeDownloadsSidebarTab === 'export') {
    renderDownloadsExport(sidebar);
  }
}

function renderDownloadsAnalytics(sidebar) {
  const downloadTitle = document.createElement('h3');
  downloadTitle.textContent = 'DOWNLOAD ANALYTICS';
  sidebar.appendChild(downloadTitle);

  const activityBlock = document.createElement('div');
  activityBlock.className = 'stats-wrapper';

  const activityTitle = document.createElement('h1');
  activityTitle.textContent = 'Activity';
  activityBlock.appendChild(activityTitle);

  const activityChartWrapper = document.createElement('div');
  activityChartWrapper.className = 'downloads-chart-wrapper';
  // activityChartWrapper.style.height = '60px';

  const activityCanvas = document.createElement('canvas');
  activityCanvas.id = 'downloads-activity-chart';
  activityCanvas.style.width = '100%';
  activityCanvas.style.height = '180px';
  activityChartWrapper.appendChild(activityCanvas);

  activityBlock.appendChild(activityChartWrapper);
  sidebar.appendChild(activityBlock);
  renderDownloadsActivityChart();

  sidebar.appendChild(document.createElement('hr'));

  const sourceArtistBlock = document.createElement('div');
  sourceArtistBlock.className = 'stats-wrapper';

  const downloadChartTitle = document.createElement('h1');
  downloadChartTitle.textContent = 'Sources & Artists';
  sourceArtistBlock.appendChild(downloadChartTitle);

  const chartWrapper = document.createElement('div');
  chartWrapper.className = 'downloads-chart-wrapper';
  // chartWrapper.style.height = '100px';

  const chartCanvas = document.createElement('canvas');
  chartCanvas.id = 'downloads-source-artist-chart';
  chartCanvas.style.width = '100%';
  chartCanvas.style.height = '200px';
  chartWrapper.appendChild(chartCanvas);

  sourceArtistBlock.appendChild(chartWrapper);
  sidebar.appendChild(sourceArtistBlock);
  renderDownloadsStatsChart();

  sidebar.appendChild(document.createElement('hr'));

  const fileTypeBlock = document.createElement('div');
  fileTypeBlock.className = 'stats-wrapper';
  fileTypeBlock.style.flexGrow = '0';

  const pieTitle = document.createElement('h1');
  pieTitle.textContent = 'Downloaded File Types';
  fileTypeBlock.appendChild(pieTitle);

  const pieWrapper = document.createElement('div');
  pieWrapper.className = 'downloads-chart-wrapper';
  pieWrapper.style.height = '100px';
  pieWrapper.style.display = 'flex';
  pieWrapper.style.flexDirection = 'column';

  const pieCanvas = document.createElement('canvas');
  pieCanvas.id = 'downloads-filetype-chart';
  pieCanvas.style.width = '100%';
  pieWrapper.appendChild(pieCanvas);

  fileTypeBlock.appendChild(pieWrapper);
  sidebar.appendChild(fileTypeBlock);
  renderDownloadsFileTypeChart();

  // sidebar.appendChild(document.createElement('hr'));

  // const mostUsedTags = document.createElement('div');
  // mostUsedTags.className = 'stats-wrapper';

  // const mostUsedTagsTitle = document.createElement('h1');
  // mostUsedTagsTitle.textContent = 'Favorite Tags';
  // mostUsedTags.appendChild(mostUsedTagsTitle);
  // const tagsContainer = document.createElement('div');
  // tagsContainer.className = 'tags-container';
  // tagsContainer.id = 'downloads-tags-container';
  // mostUsedTags.appendChild(tagsContainer);
  // sidebar.appendChild(mostUsedTags);

  // renderDownloadsTags();
}

function renderDownloadsMosaic(sidebar) {
  const mosaicTitle = document.createElement('h3');
  mosaicTitle.textContent = 'MOSAIC CREATOR';
  sidebar.appendChild(mosaicTitle);

  const mosaicInputContainer = document.createElement('div');
  mosaicInputContainer.className = 'mosaic-container';
  const mosaicInputTitle = document.createElement('h1');
  mosaicInputTitle.textContent = 'Input Image';
  const mosaicInputDiv = document.createElement('div');
  mosaicInputDiv.className = 'mosaic-file-container';
  mosaicInputDiv.textContent = 'Click or drag an image here';
  const mosaicInput = document.createElement('input');
  mosaicInput.className = 'input-container';
  mosaicInput.type = 'file';
  mosaicInput.multiple = false;
  mosaicInput.accept = 'image/*';
  mosaicInput.style.display = 'none';
  mosaicInput.style.pointerEvents = 'none';
  
  const mosaicImage = document.createElement('img');
  mosaicImage.id = 'mosaic-input';
  
  // Handle file change to display image
  mosaicInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) {
      const reader = new FileReader();
      reader.onload = (event) => {
        mosaicImage.src = event.target.result;
      };
      reader.readAsDataURL(e.target.files[0]);
    }
  });

  mosaicImage.addEventListener('load', () => {
    mosaicInputDiv.style.color = 'var(--bg-darkest)';
    renderDownloadsOutputPreview();
  });
  
  // Allow clicking the container to open file picker
  mosaicInputDiv.addEventListener('click', () => {
    mosaicInput.click();
  });
  mosaicInputDiv.style.cursor = 'pointer';
  
  // Add drag and drop handlers to the visible container (not the hidden input)
  mosaicInputDiv.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.stopPropagation();
    mosaicInputDiv.classList.add('dragover');
  });
  
  mosaicInputDiv.addEventListener('dragleave', (e) => {
    e.preventDefault();
    e.stopPropagation();
    mosaicInputDiv.classList.remove('dragover');
  });
  
  mosaicInputDiv.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    mosaicInputDiv.classList.remove('dragover');
    
    const files = e.dataTransfer.files;
    
    // Try alternate approach with DataTransferItemList
    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      let fileFound = false;
      
      for (let i = 0; i < e.dataTransfer.items.length; i++) {
        const item = e.dataTransfer.items[i];
        
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file) {
            const reader = new FileReader();
            reader.onload = (event) => {
              mosaicImage.src = event.target.result;
              mosaicInputDiv.classList.add('has-file');
            };
            reader.readAsDataURL(file);
            fileFound = true;
            break;
          }
        } else if (item.kind === 'string') {
          if (item.type === 'text/uri-list' || item.type === 'text/plain') {
            item.getAsString(async (urlString) => {
              try {
                // Extract the URL (remove any whitespace/newlines)
                const imageUrl = urlString.trim().split('\n')[0];
                
                const response = await fetch(imageUrl);
                if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
                
                const blob = await response.blob();
                
                const reader = new FileReader();
                reader.onload = (event) => {
                  mosaicImage.src = event.target.result;
                  mosaicInputDiv.classList.add('has-file');
                };
                reader.readAsDataURL(blob);
                fileFound = true;
              } catch (error) {
                // Silently fail if fetch doesn't work
              }
            });
            break;
          }
        }
      }
    } else if (files && files.length > 0) {
      const file = files[0];
      const reader = new FileReader();
      reader.onload = (event) => {
        mosaicImage.src = event.target.result;
        mosaicInputDiv.classList.add('has-file');
      };
      reader.readAsDataURL(file);
    }
  });
  
  mosaicInputDiv.appendChild(mosaicInput);
  mosaicInputDiv.appendChild(mosaicImage);
  mosaicInputContainer.appendChild(mosaicInputTitle);
  mosaicInputContainer.appendChild(mosaicInputDiv);
  sidebar.appendChild(mosaicInputContainer);

  const mosaicOutputContainer = document.createElement('div');
  mosaicOutputContainer.className = 'mosaic-container';
  const mosaicOutputTitle = document.createElement('h1');
  mosaicOutputTitle.textContent = 'Output Image';
  const mosaicOutputDiv = document.createElement('div');
  mosaicOutputDiv.className = 'mosaic-file-container';
  const mosaicOutput = document.createElement('div');
  mosaicOutput.className = 'output-container';
  mosaicOutput.id = 'mosaic-output';
  const mosaicProgressBar = document.createElement('div');
  mosaicProgressBar.className = 'mosaic-progress-bar';
  mosaicProgressBar.id = 'mosaic-progress-bar';
  const mosaicProgressRect = document.createElement('div');
  mosaicProgressRect.className = 'mosaic-progress-rect';
  mosaicProgressRect.id = 'mosaic-progress-rect';
  const mosaicProgressText = document.createElement('span');
  mosaicProgressText.className = 'mosaic-progress-text';
  mosaicProgressText.id = 'mosaic-progress-text';
  mosaicProgressText.textContent = '0%';
  mosaicProgressBar.appendChild(mosaicProgressRect);
  mosaicProgressBar.appendChild(mosaicProgressText);
  const mosaicEstimatedTime = document.createElement('span');
  mosaicEstimatedTime.className = 'mosaic-estimated-time';
  mosaicEstimatedTime.id = 'mosaic-estimated-time';
  mosaicEstimatedTime.textContent = '';
  mosaicOutputDiv.appendChild(mosaicOutput);
  mosaicOutputDiv.appendChild(mosaicProgressBar);
  mosaicOutputContainer.appendChild(mosaicOutputTitle);
  mosaicOutputContainer.appendChild(mosaicOutputDiv);
  mosaicOutputContainer.appendChild(mosaicEstimatedTime);
  sidebar.appendChild(mosaicOutputContainer);

  sidebar.appendChild(document.createElement('hr'));

  //add slider to control mosaic tile size (allow 80, 100, 120)
  const tileSizeContainer = document.createElement('div');
  tileSizeContainer.className = 'mosaic-container';
  const tileSizeTitle = document.createElement('h1');
  tileSizeTitle.textContent = 'Tile Size';
  const tileSizeInput = document.createElement('input');
  tileSizeInput.className = 'input-slider';
  tileSizeInput.id = 'tile-size-input';
  tileSizeInput.type = 'range';
  tileSizeInput.min = '80';
  tileSizeInput.max = '120';
  tileSizeInput.value = '80';
  tileSizeInput.step = '20';
  const tileSizeValue = document.createElement('span');
  tileSizeValue.textContent = tileSizeInput.value + 'x' + tileSizeInput.value;
  
  tileSizeInput.addEventListener('input', () => {
    tileSizeValue.textContent = tileSizeInput.value + 'x' + tileSizeInput.value;
    renderDownloadsOutputPreview();
  });
  
  tileSizeContainer.appendChild(tileSizeTitle);
  tileSizeContainer.appendChild(tileSizeValue);
  tileSizeContainer.appendChild(tileSizeInput);
  sidebar.appendChild(tileSizeContainer);

  //add slider to control grid size (allow 100 to 1000 tiles)
  const gridSizeContainer = document.createElement('div');
  gridSizeContainer.className = 'mosaic-container';
  const gridSizeTitle = document.createElement('h1');
  gridSizeTitle.textContent = 'Grid Size';
  const gridSizeInput = document.createElement('input');
  gridSizeInput.className = 'input-slider';
  gridSizeInput.id = 'grid-size-input';
  gridSizeInput.type = 'range';
  gridSizeInput.min = '100';
  gridSizeInput.max = '1000';
  gridSizeInput.value = '100';
  gridSizeInput.step = '50';
  const gridSizeValue = document.createElement('span');
  gridSizeValue.textContent = gridSizeInput.value + ' tiles';
  
  gridSizeInput.addEventListener('input', () => {
    gridSizeValue.textContent = gridSizeInput.value + ' tiles';
  });
  
  gridSizeContainer.appendChild(gridSizeTitle);
  gridSizeContainer.appendChild(gridSizeValue);
  gridSizeContainer.appendChild(gridSizeInput);
  sidebar.appendChild(gridSizeContainer);

  sidebar.appendChild(document.createElement('hr'));
  
  const runMosaicBtn = document.createElement('button');
  runMosaicBtn.className = 'run-mosaic-btn';
  runMosaicBtn.id = 'run-mosaic-btn';
  runMosaicBtn.textContent = 'Build Mosaic';
  runMosaicBtn.addEventListener('click', () => {
    buildMosaic();
  });
  sidebar.appendChild(runMosaicBtn);
}

function buildMosaic() {
  document.getElementById('run-mosaic-btn').disabled = true;
  document.getElementById('mosaic-progress-bar').classList.add('active');
  document.getElementById('tile-size-input').disabled = true;
  document.getElementById('grid-size-input').disabled = true;
  
  // Reset progress bar
  const progressRect = document.getElementById('mosaic-progress-rect');
  if (progressRect) {
    progressRect.style.width = '0%';
  }

  const tileSize = parseInt(document.getElementById('tile-size-input').value) || 80;
  const gridSize = parseInt(document.getElementById('grid-size-input').value) || 100;
  const mosaicInputImg = document.getElementById('mosaic-input');
  
  // Get image dimensions
  const imageWidth = mosaicInputImg.naturalWidth;
  const imageHeight = mosaicInputImg.naturalHeight;
  
  if (!imageWidth || !imageHeight) {
    showToast('Error: Unable to get image dimensions. Please ensure an image is loaded.', 'error');
    document.getElementById('run-mosaic-btn').disabled = false;
    document.getElementById('mosaic-progress-bar').classList.remove('active');
    return;
  }
  
  // Calculate grid dimensions based on aspect ratio
  const aspectRatio = imageWidth / imageHeight;
  const columns = Math.round(Math.sqrt(gridSize * aspectRatio));
  const rows = Math.round(Math.sqrt(gridSize / aspectRatio));
  
  // Calculate cell dimensions from tile size
  const cellWidth = tileSize;
  const cellHeight = tileSize;
  
  // Convert image to base64
  const canvas = document.createElement('canvas');
  canvas.width = imageWidth;
  canvas.height = imageHeight;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(mosaicInputImg, 0, 0);
  const imageBase64 = canvas.toDataURL('image/png');
  
  // Generate unique request ID
  const requestId = `mosaic-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  
  // Call the endpoint
  (async () => {
    try {
      let resultFilename = null;
      let generationCompleted = false;
      const estimatedTimeEl = document.getElementById('mosaic-estimated-time');
      let generationStartTime = Date.now();
      const progressSamples = [];
      let lastProgress = null;
      let lastProgressTime = null;

      if (estimatedTimeEl) {
        estimatedTimeEl.textContent = '';
      }

      const formatEstimatedTime = (seconds) => {
        const totalSeconds = Math.max(0, Math.round(seconds));
        const hours = Math.floor(totalSeconds / 3600);
        const minutes = Math.floor((totalSeconds % 3600) / 60);
        const secs = totalSeconds % 60;
        const parts = [];
        if (hours > 0) parts.push(`${hours}h`);
        if (minutes > 0) parts.push(`${minutes}m`);
        parts.push(`${secs}s`);
        return parts.join(' ');
      };

      const addProgressSample = (progress, time) => {
        if (progressSamples.length > 0) {
          const lastSample = progressSamples[progressSamples.length - 1];
          if (progress < lastSample.progress) return; // ignore regressions
          if (progress === lastSample.progress) {
            lastSample.time = time;
            return;
          }
        }

        progressSamples.push({ progress, time });
        if (progressSamples.length > 6) {
          progressSamples.shift();
        }
      };

      const getSmoothedRate = () => {
        if (progressSamples.length < 2) return null;

        let totalWeight = 0;
        let weightedRate = 0;

        for (let i = 1; i < progressSamples.length; i += 1) {
          const prev = progressSamples[i - 1];
          const cur = progressSamples[i];
          const deltaPct = cur.progress - prev.progress;
          const deltaSeconds = (cur.time - prev.time) / 1000;
          if (deltaPct <= 0 || deltaSeconds <= 0) continue;
          const rate = deltaPct / deltaSeconds;
          const weight = i; // more recent pairs get more weight
          weightedRate += rate * weight;
          totalWeight += weight;
        }

        if (totalWeight === 0) return null;
        return weightedRate / totalWeight;
      };

      let etaList = [];

      const updateEstimatedTime = (progressValue) => {
        if (!estimatedTimeEl) return;
        const progress = Math.max(0, Math.min(100, Number(progressValue) || 0));

        if (progress >= 96) {
          estimatedTimeEl.textContent = 'Estimated time left: 2s';
          return;
        }

        const now = Date.now();
        addProgressSample(progress, now);

        let etaSeconds = null;
        const rate = getSmoothedRate();
        if (rate && rate > 0) {
          const remainingPct = Math.max(0, 96 - progress);
          etaSeconds = remainingPct / rate;
        }

        if (etaSeconds === null && progress > 0) {
          const elapsedSeconds = (now - generationStartTime) / 1000;
          if (elapsedSeconds > 0) {
            const overallRate = progress / elapsedSeconds;
            if (overallRate > 0) {
              const remainingPct = Math.max(0, 96 - progress);
              etaSeconds = remainingPct / overallRate;
            }
          }
        }

        if (etaSeconds !== null && etaSeconds >= 0) {
          etaList.push(etaSeconds);
          estimatedTimeEl.textContent = `Estimated time left: ${formatEstimatedTime(etaSeconds)}`;
        }
      };

      // Step-based animation variables
      let currentProgress = 0;
      let targetProgress = 0;
      let progressIntervalId = null;
      
      // Animation loop that steps towards target progress
      const animateMosaicProgress = () => {
        if (currentProgress < targetProgress) {
          // Calculate the remaining distance to target
          const remainingDistance = targetProgress - currentProgress;
          
          // Move 8% of remaining distance each step for smooth but responsive animation
          const stepSize = Math.max(remainingDistance * 0.08, 0.1);
          currentProgress += stepSize;
          
          // Allow reaching the actual target progress
          if (currentProgress > targetProgress) {
            currentProgress = targetProgress;
          }
        } else if (currentProgress > targetProgress) {
          // If somehow above target, come back down to target
          currentProgress = targetProgress;
        }
        
        const progressRect = document.getElementById('mosaic-progress-rect');
        const progressText = document.getElementById('mosaic-progress-text');
        if (progressRect) {
          progressRect.style.width = currentProgress + '%';
        }
        if (progressText) {
          // Truncate to 2 decimals instead of rounding to show precise values
          const truncatedProgress = Math.floor(currentProgress * 100) / 100;
          progressText.textContent = truncatedProgress.toFixed(2) + '%';
        }
        
        if (!generationCompleted) {
          progressIntervalId = setTimeout(animateMosaicProgress, 500); // Step every 500ms
        }
      };
      
      // Start animation loop
      animateMosaicProgress();
      
      // Define polling function BEFORE starting anything
      const pollProgress = () => {
        if (generationCompleted) return;
        
        const progressUrl = `http://localhost:3001/api/mosaic-progress?requestId=${requestId}`;
        
        setTimeout(() => {
          fetch(progressUrl)
            .then(r => r.json())
            .then(progressData => {
              
              if (progressData.success) {
                const progress = Number(progressData.progress) || 0;
                const now = Date.now();
                lastProgress = progress;
                lastProgressTime = now;
                updateEstimatedTime(progress);
                
                // Progress should only move forward, never backward
                // Use Math.max to ensure we don't regress to lower values
                targetProgress = Math.max(targetProgress, progress);
                
                if (progressData.status === 'completed') {
                  generationCompleted = true;
                  
                  // Cancel animation and set to 100%
                  if (progressIntervalId) {
                    clearTimeout(progressIntervalId);
                  }
                  const progressRect = document.getElementById('mosaic-progress-rect');
                  if (progressRect) {
                    progressRect.style.width = '100%';
                  }
                  if (estimatedTimeEl) {
                    estimatedTimeEl.textContent = '';
                  }
                  
                  // Get filename from progress response
                  const filename = progressData.filename || resultFilename;
                  
                  // Display the result
                  if (filename) {
                    const outputImage = document.getElementById('mosaic-output');
                    const resultImg = document.createElement('img');
                    resultImg.src = `http://localhost:3001/serve-mosaic-file/${encodeURIComponent(filename)}`;
                    resultImg.style.width = '100%';
                    resultImg.style.height = 'auto';
                    resultImg.style.display = 'block';
                    resultImg.style.cursor = 'pointer';
                    outputImage.innerHTML = '';
                    outputImage.appendChild(resultImg);
                    
                    // Add click listener to save mosaic when clicked
                    resultImg.addEventListener('click', async () => {
                      try {
                        if (window.electronAPI && window.electronAPI.saveMosaicFile) {
                          // Electron mode: use IPC to save
                          const result = await window.electronAPI.saveMosaicFile(
                            resultImg.src,
                            `mosaic-${Date.now()}.jpg`
                          );
                          if (result.error) {
                            console.error('Error saving mosaic:', result.error);
                            showToast('Error saving mosaic: ' + result.error, 'error');
                          }
                        } else {
                          // Browser mode: download directly
                          const response = await fetch(resultImg.src);
                          const blob = await response.blob();
                          const url = URL.createObjectURL(blob);
                          const link = document.createElement('a');
                          link.href = url;
                          link.download = `mosaic-${Date.now()}.jpg`;
                          document.body.appendChild(link);
                          link.click();
                          document.body.removeChild(link);
                          URL.revokeObjectURL(url);
                        }
                      } catch (err) {
                        console.error('Failed to save mosaic:', err);
                      }
                    });
                  } else {
                    console.warn('[MOSAIC] Status completed but filename is not available');
                  }
                  document.getElementById('run-mosaic-btn').disabled = false;
                  document.getElementById('mosaic-progress-bar').classList.remove('active');
                  document.getElementById('tile-size-input').disabled = false;
                  document.getElementById('grid-size-input').disabled = false;
                } else if (progressData.status === 'error') {
                  generationCompleted = true;
                  
                  // Cancel animation on error
                  if (progressIntervalId) {
                    clearTimeout(progressIntervalId);
                  }
                  throw new Error(progressData.error || 'Generation error occurred');
                } else if (!generationCompleted) {
                  // Continue polling
                  setTimeout(pollProgress, 100);
                }
              } else {
                console.error('[MOSAIC] Progress response not successful:', progressData);
                if (!generationCompleted) {
                  setTimeout(pollProgress, 200);
                }
              }
            })
            .catch(err => {
              console.error('[MOSAIC] Error polling progress:', err);
              if (!generationCompleted) {
                // Continue polling even on error
                setTimeout(pollProgress, 200);
              }
            });
        }, 800); // Slight delay before each poll to avoid tight loop
      };
      
      // Send POST request - will get immediate 202 response
      const postPromise = fetch('http://localhost:3001/api/generate-mosaic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64,
          filename: `mosaic-input-${Date.now()}.png`,
          cellWidth,
          cellHeight,
          columns,
          rows,
          gridSize,
          requestId
        })
      });
      
      // Start polling immediately (in parallel with POST)
      setTimeout(() => {
        pollProgress();
      }, 50); // Small delay to let server start processing
      
      // Wait for initial POST response (202 Accepted)
      const response = await postPromise;
      const data = await response.json();
      
      if (!data.success) {
        throw new Error(data.error || 'Mosaic generation failed to start');
      }
      
      // Continue polling until completion - the filename will be available from progress endpoint
      // when status is 'completed'
    } catch (error) {
      console.error('[MOSAIC] Error building mosaic:', error);
      generationCompleted = true;
      if (progressIntervalId) {
        clearTimeout(progressIntervalId);
      }
      showToast('Error building mosaic: ' + (error.message || error), 'error');
      document.getElementById('run-mosaic-btn').disabled = false;
      setTimeout(() => {
      document.getElementById('mosaic-progress-bar').classList.remove('active');
      }, 500);
      document.getElementById('tile-size-input').disabled = false;
      document.getElementById('grid-size-input').disabled = false;
    }
  })();
}

// Find the post with aspect ratio closest to the target
function findBestMatchingPost(posts, targetX, targetY) {
  if (!posts || posts.length === 0) return null;
  if (!targetX || !targetY || targetX <= 0 || targetY <= 0) return posts[0];
  
  const targetRatio = targetY / targetX;
  
  let bestPost = posts[0];
  let bestDifference = Math.abs(bestPost.aspectRatio - targetRatio);
  
  for (let i = 1; i < posts.length; i++) {
    const post = posts[i];
    const postRatio = post.aspectRatio;
    if (!postRatio || postRatio <= 0) continue;
    
    const difference = Math.abs(postRatio - targetRatio);
    if (difference < bestDifference) {
      bestDifference = difference;
      bestPost = post;
    }
  }
  
  return bestPost;
}

// Find the post with aspect ratio furthest from the target
// Find post furthest toward X aspect (widest/lowest ratio)
function findFurthestMatchingPostByX(posts) {
  if (!posts || posts.length === 0) return null;
  
  let furthestPost = posts[0];
  let minRatio = furthestPost.aspectRatio || 0;
  
  for (let i = 1; i < posts.length; i++) {
    const post = posts[i];
    const postRatio = post.aspectRatio || 0;
    if (postRatio < minRatio) {
      minRatio = postRatio;
      furthestPost = post;
    }
  }
  
  return furthestPost;
}

// Find post furthest toward Y aspect (tallest/highest ratio)
function findFurthestMatchingPostByY(posts) {
  if (!posts || posts.length === 0) return null;
  
  let furthestPost = posts[0];
  let maxRatio = furthestPost.aspectRatio || 0;
  
  for (let i = 1; i < posts.length; i++) {
    const post = posts[i];
    const postRatio = post.aspectRatio || 0;
    if (postRatio > maxRatio) {
      maxRatio = postRatio;
      furthestPost = post;
    }
  }
  
  return furthestPost;
}

// Parse aspect ratio string (e.g., "16:9" or "1.78") and return decimal value
function parseAspectRatio(ratioString) {
  if (!ratioString || !ratioString.trim()) {
    return null;
  }
  
  ratioString = ratioString.trim();
  
  // Check if it's in format "W:H"
  if (ratioString.includes(':')) {
    const parts = ratioString.split(':');
    if (parts.length === 2) {
      const width = parseFloat(parts[0]);
      const height = parseFloat(parts[1]);
      if (!isNaN(width) && !isNaN(height) && width !== 0) {
        // Note: calculate as height/width (inverted) in case database stores aspect ratio inversely
        const result = height / width;
        return result;
      }
    }
  }
  
  // Try to parse as decimal
  const decimal = parseFloat(ratioString);
  if (!isNaN(decimal) && decimal > 0) {
    return decimal;
  }
  
  return null;
}

// Filter posts by file type (image, gif, video)
function filterPostsByFileType(posts, allowImage = true, allowGif = true, allowVideo = true) {
  const imageExtensions = ['.jpg', '.jpeg', '.png', '.bmp', '.webp', '.tiff'];
  const gifExtensions = ['.gif'];
  const videoExtensions = ['.mp4', '.webm', '.mkv', '.avi', '.mov', '.flv', '.wmv', '.m4v'];

  return posts.filter(post => {
    if (!post.imageUrl) return false;

    const url = post.imageUrl.toLowerCase();
    const ext = url.substring(url.lastIndexOf('.')).split('?')[0]; // Get extension, ignore query params

    if (allowImage && imageExtensions.includes(ext)) return true;
    if (allowGif && gifExtensions.includes(ext)) return true;
    if (allowVideo && videoExtensions.includes(ext)) return true;

    return false;
  });
}

// Filter posts by date - only include posts from selected date onwards
function filterPostsByDate(posts, dateThreshold) {
  if (!dateThreshold) return posts;

  // Parse date as local timezone midnight (not UTC)
  const [year, month, day] = dateThreshold.split('-');
  const thresholdTime = new Date(parseInt(year), parseInt(month) - 1, parseInt(day)).getTime();

  return posts.filter(post => {
    // Use createdAt if available, fall back to downloadedAt
    const timestamp = post.createdAt || post.downloadedAt;
    if (!timestamp) return false;
    const postTime = typeof timestamp === 'string' ? parseInt(timestamp) : timestamp;
    return postTime >= thresholdTime;
  });
}

// Filter posts by minimum resolution (height in pixels)
async function filterPostsByResolution(posts, minHeight) {
  if (!minHeight || minHeight <= 0) return posts;
  
  // Fallback: Estimate resolution based on aspect ratio
  // This is fast - just simple math for each post
  return posts.filter(post => {
    const aspectRatio = post.aspectRatio || 1;
    const estimatedHeight = estimateResolutionFromAspectRatio(post, minHeight);
    return estimatedHeight >= minHeight;
  });
}

// Estimate resolution from aspect ratio by assuming typical video/image dimensions
function estimateResolutionFromAspectRatio(post, minHeight) {
  const aspectRatio = post.aspectRatio || 1;
  
  // If aspect ratio is very close to 16:9 (videos typically), estimate video resolution
  if (aspectRatio >= 0.5 && aspectRatio <= 0.6) {
    // Likely video format - assume typical video width of 1920
    return 1920 * aspectRatio; // 1920 * 0.5625 ≈ 1080p
  }
  
  // For other aspect ratios, assume it's an image with typical width of 2000
  return Math.round(2000 * aspectRatio);
}

// Filter posts by aspect ratio with wiggle room tolerance
function filterPostsByAspectRatio(posts, targetX, targetY, wiggleRoom = 0) {
  
  if (!targetX || !targetY || targetX <= 0 || targetY <= 0) {
    // If no valid filter specified, return all posts
    return posts;
  }

  // If wiggleRoom is 100%, accept all aspect ratios
  if (wiggleRoom >= 1) {
    return posts.filter(post => post.aspectRatio && post.aspectRatio > 0);
  }
  
  const targetRatio = targetY / targetX;
  
  let matchCount = 0;
  const result = posts.filter(post => {
    const postRatio = post.aspectRatio;
    if (!postRatio || postRatio <= 0) {
      // If post has no aspect ratio, exclude it
      return false;
    }
    
    // Calculate the tolerance range
    const tolerance = targetRatio * wiggleRoom;
    const minRatio = targetRatio - tolerance;
    const maxRatio = targetRatio + tolerance;
    
    const isMatch = postRatio >= minRatio && postRatio <= maxRatio;
    if (isMatch) matchCount++;
    
    return isMatch;
  });
  
  return result;
}

// Filter posts for cropping - only include images, exclude GIFs and videos
function filterPostsForCrop(posts) {
  const imageExtensions = ['.jpg', '.jpeg', '.png', '.bmp', '.webp', '.tiff'];
  
  return posts.filter(post => {
    if (!post.imageUrl) return false;
    
    const url = post.imageUrl.toLowerCase();
    const ext = url.substring(url.lastIndexOf('.')).split('?')[0];
    
    return imageExtensions.includes(ext);
  });
}

// Filter posts for output file type conversion - only include images, exclude GIFs and videos
function filterPostsForOutputFileType(posts) {
  const imageExtensions = ['.jpg', '.jpeg', '.png', '.bmp', '.webp', '.tiff'];
  
  return posts.filter(post => {
    if (!post.imageUrl) return false;
    
    const url = post.imageUrl.toLowerCase();
    const ext = url.substring(url.lastIndexOf('.')).split('?')[0];
    
    return imageExtensions.includes(ext);
  });
}

// Perform the actual export of files
async function performExport(posts, exportFolder, progressFill, progressText, cropConfig = null, outputFormatConfig = null, outputFileTypeConfig = null) {
  
  if (!window.electronAPI || !window.electronAPI.copyFiles) {
    throw new Error('Export is only available in Desktop mode');
  }
  
  const total = posts.length;
  
  for (let i = 0; i < posts.length; i++) {
    const post = posts[i];
    const filename = getFilenameFromUrl(post.imageUrl, post.id);
    const sourceFilePath = window.downloadFolder ? 
      window.downloadFolder + '\\' + filename : 
      filename;
    
    // Determine final destination filename based on output file type and format
    let destFilename = filename;
    if (outputFormatConfig) {
      // Add dimensions to filename when resizing
      const nameWithoutExt = filename.substring(0, filename.lastIndexOf('.'));
      destFilename = nameWithoutExt + '_' + outputFormatConfig.width + 'x' + outputFormatConfig.height;
      
      if (outputFileTypeConfig) {
        // Add the file type extension
        destFilename = destFilename + '.' + outputFileTypeConfig.fileType;
      } else {
        // Keep original extension
        const ext = filename.substring(filename.lastIndexOf('.'));
        destFilename = destFilename + ext;
      }
    } else if (outputFileTypeConfig) {
      // Just change extension, no dimensions added
      const nameWithoutExt = filename.substring(0, filename.lastIndexOf('.'));
      destFilename = nameWithoutExt + '.' + outputFileTypeConfig.fileType;
    }
    
    const destFilePath = exportFolder + '\\' + destFilename;
    const tempPath1 = destFilePath.replace(/\.[^.]+$/, '.temp1');
    const tempPath2 = destFilePath.replace(/\.[^.]+$/, '.temp2');
    
    try {
      // Build operation chain: crop -> resize -> convert
      // Determine intermediate file paths
      let cropOutputPath = sourceFilePath;
      let resizeInputPath = sourceFilePath;
      let resizeOutputPath = destFilePath;
      let convertInputPath = destFilePath;
      
      if (cropConfig) {
        // Crop to temp1
        cropOutputPath = tempPath1;
        resizeInputPath = tempPath1;
        resizeOutputPath = (outputFormatConfig && outputFileTypeConfig) ? tempPath2 : destFilePath;
        convertInputPath = resizeOutputPath;
        
        await window.electronAPI.cropImage(sourceFilePath, cropOutputPath, cropConfig.x, cropConfig.y, post.aspectRatio);
      }
      
      if (outputFormatConfig) {
        // If we also need to convert, resize to temp, otherwise to dest
        if (outputFileTypeConfig && !cropConfig) {
          resizeOutputPath = tempPath1;
          convertInputPath = tempPath1;
        }
        
        await window.electronAPI.resizeImage(resizeInputPath, resizeOutputPath, outputFormatConfig.width, outputFormatConfig.height);
      }
      
      if (outputFileTypeConfig) {
        // Convert to final destination
        await window.electronAPI.convertFileType(convertInputPath, destFilePath, outputFileTypeConfig.fileType);
      }
      
      // If no operations were done, just copy the file
      if (!cropConfig && !outputFormatConfig && !outputFileTypeConfig) {
        await window.electronAPI.copyFiles(sourceFilePath, destFilePath);
      }
      
      // Clean up temp files
      const tempFiles = [];
      if (cropConfig && (outputFormatConfig || outputFileTypeConfig)) tempFiles.push(tempPath1);
      if (cropConfig && outputFormatConfig && outputFileTypeConfig) tempFiles.push(tempPath2);
      if (!cropConfig && outputFormatConfig && outputFileTypeConfig) tempFiles.push(tempPath1);
      
      if (tempFiles.length > 0) {
        try {
          await window.electronAPI.deleteFiles(tempFiles);
        } catch (e) {
          // Ignore cleanup errors
        }
      }
    } catch (error) {
      console.warn(`[performExport] Failed to process file ${destFilename}:`, error);
      // Continue with next file instead of failing completely
    }
    
    // Update progress
    const percentage = Math.round((i + 1) / total * 100);
    progressFill.style.width = percentage + '%';
    progressText.textContent = `${i + 1}/${total}`;
    
    // Allow UI to update
    await new Promise(resolve => setTimeout(resolve, 10));
  }
}

function renderDownloadsExport(sidebar) {
  const exportContainer = document.createElement('div');
  exportContainer.className = 'export-container';

  sidebar.appendChild(exportContainer);
  const exportTitle = document.createElement('h3');
  exportTitle.textContent = 'EXPORT';
  exportContainer.appendChild(exportTitle);

  // Aspect Ratio Filter Section
  const filterContainer = document.createElement('div');
  filterContainer.className = 'export-filter-container';
  exportContainer.appendChild(filterContainer);

  const filterTitle = document.createElement('h1');
  filterTitle.textContent = 'Filters';
  filterContainer.appendChild(filterTitle);

  // Aspect Ratio Section
  const aspectRatioSection = document.createElement('div');
  aspectRatioSection.className = 'export-aspect-ratio-section';

  const aspectRatioLabel = document.createElement('div');
  aspectRatioLabel.className = 'export-aspect-ratio-label export-filter-label';
  
  const aspectRatioCheckbox = document.createElement('input');
  aspectRatioCheckbox.id = 'export-aspect-ratio-checkbox';
  aspectRatioCheckbox.className = 'export-filter-checkbox';
  aspectRatioCheckbox.type = 'checkbox';
  aspectRatioCheckbox.checked = false;
  
  const aspectRatioLabelText = document.createElement('span');
  aspectRatioLabelText.textContent = 'Aspect Ratio Filter [X] : [Y]';
  
  aspectRatioLabel.appendChild(aspectRatioCheckbox);
  aspectRatioLabel.appendChild(aspectRatioLabelText);
  aspectRatioSection.appendChild(aspectRatioLabel);

  // Create wrapper for all filter content (inputs, preview, etc.)
  const aspectRatioContent = document.createElement('div');
  aspectRatioContent.className = 'export-aspect-ratio-content';
  aspectRatioContent.id = 'export-aspect-ratio-content';

  // X and Y Input Fields
  const xyInputDiv = document.createElement('div');
  xyInputDiv.className = 'export-xy-input-container';

  const xInput = document.createElement('input');
  xInput.id = 'export-aspect-ratio-x';
  xInput.className = 'export-xy-input';
  xInput.type = 'number';
  xInput.placeholder = '16';
  xInput.value = '16';
  xInput.step = '1';
  xInput.min = '1';
  xyInputDiv.appendChild(xInput);

  const yInput = document.createElement('input');
  yInput.id = 'export-aspect-ratio-y';
  yInput.className = 'export-xy-input';
  yInput.type = 'number';
  yInput.placeholder = '9';
  yInput.value = '9';
  yInput.step = '1';
  yInput.min = '1';
  xyInputDiv.appendChild(yInput);

  aspectRatioContent.appendChild(xyInputDiv);

  // Crop Checkbox
  const cropDiv = document.createElement('div');
  cropDiv.className = 'export-crop-checkbox-container';

  const cropCheckbox = document.createElement('input');
  cropCheckbox.id = 'export-crop-checkbox';
  cropCheckbox.className = 'export-filter-checkbox';
  cropCheckbox.type = 'checkbox';
  cropCheckbox.checked = false;

  const cropLabel = document.createElement('label');
  cropLabel.className = 'export-crop-label';
  cropLabel.style.display = 'flex';
  cropLabel.style.alignItems = 'center';
  cropLabel.style.gap = '8px';
  cropLabel.style.cursor = 'pointer';

  const cropLabelText = document.createElement('span');
  cropLabelText.textContent = 'Crop to Aspect Ratio (removes GIFs & videos)';

  cropLabel.appendChild(cropCheckbox);
  cropLabel.appendChild(cropLabelText);
  cropDiv.appendChild(cropLabel);
  aspectRatioContent.appendChild(cropDiv);

  // Wiggle Room Slider
  const wiggleRoomLabel = document.createElement('div');
  wiggleRoomLabel.className = 'export-wiggle-room-label';
  wiggleRoomLabel.textContent = 'Tolerance';

  const wiggleRoomSliderDiv = document.createElement('div');
  wiggleRoomSliderDiv.className = 'export-wiggle-room-slider-container';

  const wiggleRoomSlider = document.createElement('input');
  wiggleRoomSlider.id = 'export-wiggle-room-slider';
  wiggleRoomSlider.className = 'export-wiggle-room-slider';
  wiggleRoomSlider.type = 'range';
  wiggleRoomSlider.min = '0';
  wiggleRoomSlider.max = '100';
  wiggleRoomSlider.value = '0';

  const wiggleRoomValue = document.createElement('span');
  wiggleRoomValue.id = 'export-wiggle-room-value';
  wiggleRoomValue.className = 'export-wiggle-room-value';
  wiggleRoomValue.textContent = '0%';

  wiggleRoomSliderDiv.appendChild(wiggleRoomLabel);
  wiggleRoomSliderDiv.appendChild(wiggleRoomSlider);
  wiggleRoomSliderDiv.appendChild(wiggleRoomValue);
  aspectRatioContent.appendChild(wiggleRoomSliderDiv);

  // Preview Container
  const previewImageContainer = document.createElement('div');
  previewImageContainer.id = 'export-preview-image-container';
  previewImageContainer.className = 'export-preview-image';
  previewImageContainer.textContent = 'No matching posts';

  aspectRatioContent.appendChild(previewImageContainer);

  aspectRatioSection.appendChild(aspectRatioContent);
  filterContainer.appendChild(aspectRatioSection);

  // Output Format Filter Section
  const outputFormatSection = document.createElement('div');
  outputFormatSection.className = 'export-output-format-section';

  const outputFormatLabel = document.createElement('div');
  outputFormatLabel.className = 'export-output-format-label export-filter-label';

  const outputFormatCheckbox = document.createElement('input');
  outputFormatCheckbox.id = 'export-output-format-checkbox';
  outputFormatCheckbox.className = 'export-filter-checkbox';
  outputFormatCheckbox.type = 'checkbox';
  outputFormatCheckbox.checked = false;

  const outputFormatLabelText = document.createElement('span');
  outputFormatLabelText.innerHTML = 'Output Format <b>(removes GIFs & videos)</b>';

  outputFormatLabel.appendChild(outputFormatCheckbox);
  outputFormatLabel.appendChild(outputFormatLabelText);
  outputFormatSection.appendChild(outputFormatLabel);

  // Create wrapper for output format filter content
  const outputFormatContent = document.createElement('div');
  outputFormatContent.className = 'export-output-format-content';
  outputFormatContent.id = 'export-output-format-content';

  // Width input row
  const widthInputRow = document.createElement('div');
  widthInputRow.className = 'export-format-input-row';

  const widthLabelSpan = document.createElement('span');
  widthLabelSpan.className = 'export-format-label';
  widthLabelSpan.textContent = 'Width';

  const widthInput = document.createElement('input');
  widthInput.id = 'export-output-width';
  widthInput.className = 'export-format-input';
  widthInput.type = 'number';
  widthInput.placeholder = '1920';
  widthInput.min = '1';

  widthInputRow.appendChild(widthLabelSpan);
  widthInputRow.appendChild(widthInput);
  outputFormatContent.appendChild(widthInputRow);

  // Height input row
  const heightInputRow = document.createElement('div');
  heightInputRow.className = 'export-format-input-row';

  const heightLabelSpan = document.createElement('span');
  heightLabelSpan.className = 'export-format-label';
  heightLabelSpan.textContent = 'Height';

  const heightInput = document.createElement('input');
  heightInput.id = 'export-output-height';
  heightInput.className = 'export-format-input';
  heightInput.type = 'number';
  heightInput.placeholder = '1080';
  heightInput.min = '1';

  heightInputRow.appendChild(heightLabelSpan);
  heightInputRow.appendChild(heightInput);
  outputFormatContent.appendChild(heightInputRow);

  outputFormatSection.appendChild(outputFormatContent);
  filterContainer.appendChild(outputFormatSection);

  // File Type Filter Section
  const fileTypeSection = document.createElement('div');
  fileTypeSection.className = 'export-file-type-section';

  const fileTypeLabel = document.createElement('div');
  fileTypeLabel.className = 'export-file-type-label export-filter-label';

  const fileTypeCheckbox = document.createElement('input');
  fileTypeCheckbox.id = 'export-file-type-checkbox';
  fileTypeCheckbox.className = 'export-filter-checkbox';
  fileTypeCheckbox.type = 'checkbox';
  fileTypeCheckbox.checked = false;

  const fileTypeLabelText = document.createElement('span');
  fileTypeLabelText.textContent = 'File Type Filter';

  fileTypeLabel.appendChild(fileTypeCheckbox);
  fileTypeLabel.appendChild(fileTypeLabelText);
  fileTypeSection.appendChild(fileTypeLabel);

  // Create wrapper for file type filter content
  const fileTypeContent = document.createElement('div');
  fileTypeContent.className = 'export-file-type-content';
  fileTypeContent.id = 'export-file-type-content';

  // File type checkboxes container
  const fileTypeCheckboxContainer = document.createElement('div');
  fileTypeCheckboxContainer.className = 'export-file-type-checkbox-container';

  // Image checkbox
  const imageCheckboxLabel = document.createElement('label');
  imageCheckboxLabel.className = 'export-file-type-option-label';

  const imageCheckbox = document.createElement('input');
  imageCheckbox.id = 'export-file-type-image';
  imageCheckbox.className = 'export-file-type-option-checkbox';
  imageCheckbox.type = 'checkbox';
  imageCheckbox.checked = true;

  const imageCheckboxText = document.createElement('span');
  imageCheckboxText.textContent = 'Images';

  imageCheckboxLabel.appendChild(imageCheckbox);
  imageCheckboxLabel.appendChild(imageCheckboxText);
  fileTypeCheckboxContainer.appendChild(imageCheckboxLabel);

  // GIF checkbox
  const gifCheckboxLabel = document.createElement('label');
  gifCheckboxLabel.className = 'export-file-type-option-label';

  const gifCheckbox = document.createElement('input');
  gifCheckbox.id = 'export-file-type-gif';
  gifCheckbox.className = 'export-file-type-option-checkbox';
  gifCheckbox.type = 'checkbox';
  gifCheckbox.checked = true;

  const gifCheckboxText = document.createElement('span');
  gifCheckboxText.textContent = 'GIFs';

  gifCheckboxLabel.appendChild(gifCheckbox);
  gifCheckboxLabel.appendChild(gifCheckboxText);
  fileTypeCheckboxContainer.appendChild(gifCheckboxLabel);

  // Video checkbox
  const videoCheckboxLabel = document.createElement('label');
  videoCheckboxLabel.className = 'export-file-type-option-label';

  const videoCheckbox = document.createElement('input');
  videoCheckbox.id = 'export-file-type-video';
  videoCheckbox.className = 'export-file-type-option-checkbox';
  videoCheckbox.type = 'checkbox';
  videoCheckbox.checked = true;

  const videoCheckboxText = document.createElement('span');
  videoCheckboxText.textContent = 'Videos';

  videoCheckboxLabel.appendChild(videoCheckbox);
  videoCheckboxLabel.appendChild(videoCheckboxText);
  fileTypeCheckboxContainer.appendChild(videoCheckboxLabel);

  fileTypeContent.appendChild(fileTypeCheckboxContainer);
  fileTypeSection.appendChild(fileTypeContent);
  filterContainer.appendChild(fileTypeSection);

  // Date Filter Section
  const dateSection = document.createElement('div');
  dateSection.className = 'export-date-section';

  const dateLabel = document.createElement('div');
  dateLabel.className = 'export-date-label export-filter-label';

  const dateCheckbox = document.createElement('input');
  dateCheckbox.id = 'export-date-checkbox';
  dateCheckbox.className = 'export-filter-checkbox';
  dateCheckbox.type = 'checkbox';
  dateCheckbox.checked = false;

  const dateLabelText = document.createElement('span');
  dateLabelText.textContent = 'Date Filter (From)';

  dateLabel.appendChild(dateCheckbox);
  dateLabel.appendChild(dateLabelText);
  dateSection.appendChild(dateLabel);

  // Create wrapper for date filter content
  const dateContent = document.createElement('div');
  dateContent.className = 'export-date-content';
  dateContent.id = 'export-date-content';

  // Date input
  const dateInputWrapper = document.createElement('div');
  dateInputWrapper.className = 'export-date-input-wrapper';

  const dateInput = document.createElement('input');
  dateInput.id = 'export-date-input';
  dateInput.className = 'export-date-input';
  dateInput.type = 'date';
  // Set default to today's date
  const today = new Date();
  dateInput.value = today.toISOString().split('T')[0];

  dateInputWrapper.appendChild(dateInput);
  dateContent.appendChild(dateInputWrapper);
  dateSection.appendChild(dateContent);
  filterContainer.appendChild(dateSection);

  // Resolution Filter Section
  const resolutionSection = document.createElement('div');
  resolutionSection.className = 'export-resolution-section';

  const resolutionLabel = document.createElement('div');
  resolutionLabel.className = 'export-resolution-label export-filter-label';

  const resolutionCheckbox = document.createElement('input');
  resolutionCheckbox.id = 'export-resolution-checkbox';
  resolutionCheckbox.className = 'export-filter-checkbox';
  resolutionCheckbox.type = 'checkbox';
  resolutionCheckbox.checked = false;

  const resolutionLabelText = document.createElement('span');
  resolutionLabelText.textContent = 'Minimum Resolution';

  resolutionLabel.appendChild(resolutionCheckbox);
  resolutionLabel.appendChild(resolutionLabelText);
  resolutionSection.appendChild(resolutionLabel);

  // Create wrapper for resolution filter content
  const resolutionContent = document.createElement('div');
  resolutionContent.className = 'export-resolution-content';
  resolutionContent.id = 'export-resolution-content';

  // Resolution dropdown
  const resolutionDropdown = document.createElement('select');
  resolutionDropdown.id = 'export-resolution-select';
  resolutionDropdown.className = 'export-resolution-select';
  
  const resolutions = [
    { label: 'Any Resolution', value: 0 },
    { label: '420p', value: 420 },
    { label: '720p', value: 720 },
    { label: '1080p', value: 1080 },
    { label: '1440p (2K)', value: 1440 },
    { label: '2160p (4K)', value: 2160 },
    { label: '4320p (8K)', value: 4320 }
  ];
  
  resolutions.forEach(res => {
    const option = document.createElement('option');
    option.value = res.value;
    option.textContent = res.label;
    resolutionDropdown.appendChild(option);
  });
  
  resolutionContent.appendChild(resolutionDropdown);
  resolutionSection.appendChild(resolutionContent);
  filterContainer.appendChild(resolutionSection);

  // Output File Type Filter Section
  const outputFileTypeSection = document.createElement('div');
  outputFileTypeSection.className = 'export-output-file-type-section';

  const outputFileTypeLabel = document.createElement('div');
  outputFileTypeLabel.className = 'export-output-file-type-label export-filter-label';

  const outputFileTypeCheckbox = document.createElement('input');
  outputFileTypeCheckbox.id = 'export-output-file-type-checkbox';
  outputFileTypeCheckbox.className = 'export-filter-checkbox';
  outputFileTypeCheckbox.type = 'checkbox';
  outputFileTypeCheckbox.checked = false;

  const outputFileTypeLabelText = document.createElement('span');
  outputFileTypeLabelText.textContent = 'Output File Type';

  outputFileTypeLabel.appendChild(outputFileTypeCheckbox);
  outputFileTypeLabel.appendChild(outputFileTypeLabelText);
  outputFileTypeSection.appendChild(outputFileTypeLabel);

  // Create wrapper for output file type filter content
  const outputFileTypeContent = document.createElement('div');
  outputFileTypeContent.className = 'export-output-file-type-content';
  outputFileTypeContent.id = 'export-output-file-type-content';

  const outputFileTypeDropdown = document.createElement('select');
  outputFileTypeDropdown.id = 'export-output-file-type-dropdown';
  outputFileTypeDropdown.className = 'export-output-file-type-select';

  const fileTypes = [
    { value: 'png', text: 'PNG' },
    { value: 'jpg', text: 'JPG' },
    { value: 'jpeg', text: 'JPEG' },
    { value: 'tiff', text: 'TIFF' },
    { value: 'webp', text: 'WebP' },
    { value: 'ico', text: 'ICO' },
    { value: 'dds', text: 'DDS' }
  ];

  fileTypes.forEach(type => {
    const option = document.createElement('option');
    option.value = type.value;
    option.textContent = type.text;
    outputFileTypeDropdown.appendChild(option);
  });

  outputFileTypeContent.appendChild(outputFileTypeDropdown);
  outputFileTypeSection.appendChild(outputFileTypeContent);
  filterContainer.appendChild(outputFileTypeSection);

  exportContainer.appendChild(filterContainer);

  // End Container
  const endContainer = document.createElement('div');
  endContainer.className = 'export-end-container';
  exportContainer.appendChild(endContainer);

  // Count Display
  const countContainer = document.createElement('div');
  countContainer.className = 'export-count-container';

  const countDisplay = document.createElement('div');
  countDisplay.id = 'export-count-display-total';
  countDisplay.className = 'export-count-display-total';
  countDisplay.textContent = '0 posts will be exported';

  countContainer.appendChild(countDisplay);
  endContainer.appendChild(countContainer);

  // Export Button with integrated progress
  const exportButton = document.createElement('button');
  exportButton.id = 'export-button';
  exportButton.className = 'export-button';

  // Progress fill div (behind text)
  const exportButtonProgress = document.createElement('div');
  exportButtonProgress.className = 'export-button-progress';
  exportButton.appendChild(exportButtonProgress);

  // Button text (on top)
  const exportButtonText = document.createElement('span');
  exportButtonText.className = 'export-button-text';
  exportButtonText.textContent = 'Export';
  exportButton.appendChild(exportButtonText);

  endContainer.appendChild(exportButton);

  // Progress Bar (initially hidden)
  const progressContainer = document.createElement('div');
  progressContainer.id = 'export-progress-container';
  progressContainer.className = 'export-progress-container';

  const progressTitle = document.createElement('div');
  progressTitle.className = 'export-progress-title';
  progressTitle.textContent = 'Export Progress';
  progressContainer.appendChild(progressTitle);

  const progressBar = document.createElement('div');
  progressBar.id = 'export-progress-bar';
  progressBar.className = 'export-progress-bar';

  const progressFill = document.createElement('div');
  progressFill.id = 'export-progress-fill';
  progressFill.className = 'export-progress-fill';

  const progressText = document.createElement('span');
  progressText.id = 'export-progress-text';
  progressText.className = 'export-progress-text';
  progressText.textContent = '0/0';

  progressBar.appendChild(progressFill);
  progressBar.appendChild(progressText);
  progressContainer.appendChild(progressBar);
  endContainer.appendChild(progressContainer);

  // Event listeners for filtering - define updateExportCount first
  const updateExportCount = async () => {
    const x = parseFloat(xInput.value) || 0;
    const y = parseFloat(yInput.value) || 0;
    const wiggleRoom = parseInt(wiggleRoomSlider.value) / 100;
    
    const posts = Array.isArray(window.allDownloadedPosts) ? window.allDownloadedPosts : [];

    
    // Only apply aspect ratio filter if checkbox is enabled
    let filteredPosts = aspectRatioCheckbox.checked ? filterPostsByAspectRatio(posts, x, y, wiggleRoom) : posts;
    
    // Only apply file type filter if checkbox is enabled
    if (fileTypeCheckbox.checked) {
      const allowImage = imageCheckbox.checked;
      const allowGif = gifCheckbox.checked;
      const allowVideo = videoCheckbox.checked;
      filteredPosts = filterPostsByFileType(filteredPosts, allowImage, allowGif, allowVideo);
    }

    // Only apply date filter if checkbox is enabled
    if (dateCheckbox.checked) {
      filteredPosts = filterPostsByDate(filteredPosts, dateInput.value);
    }

    // Only apply resolution filter if checkbox is enabled
    if (resolutionCheckbox.checked) {
      const minHeight = parseInt(resolutionDropdown.value) || 0;
      filteredPosts = await filterPostsByResolution(filteredPosts, minHeight);
    }

    // Only apply crop filter if checkbox is enabled
    if (cropCheckbox.checked) {
      filteredPosts = filterPostsForCrop(filteredPosts);
    }

    // Only apply output file type filter if checkbox is enabled
    if (outputFileTypeCheckbox.checked) {
      filteredPosts = filterPostsForOutputFileType(filteredPosts);
    }

    // If output format is enabled, filter out videos and gifs
    if (outputFormatCheckbox.checked) {
      filteredPosts = filterPostsForOutputFileType(filteredPosts);
    }
     
    // Calculate total file size from actual files in download folder
    let totalFileSize = 0;
    if (window.downloadFolder && filteredPosts.length > 0) {
      try {
        if (window.electronAPI?.getFileSizes) {
          // Electron mode: get actual file sizes
          const filePaths = filteredPosts.map(post => {
            const filename = getFilenameFromUrl(post.imageUrl, post.id);
            return window.downloadFolder + '\\' + filename;
          });
          
          const fileSizes = await window.electronAPI.getFileSizes(filePaths);
          totalFileSize = fileSizes.reduce((sum, result) => sum + result.size, 0);
        }
        // Browser mode: skip file size calculation (no file system access)
      } catch (e) {
        showToast(`Could not calculate file sizes: ${e.message}`);
      }
    }
    
    // Format file size
    const formatFileSize = (bytes) => {
      if (bytes === 0) return '0 B';
      const k = 1024;
      const sizes = ['B', 'KB', 'MB', 'GB'];
      const i = Math.floor(Math.log(bytes) / Math.log(k));
      return (bytes / Math.pow(k, i)).toFixed(2) + ' ' + sizes[i];
    };
    
    const sizeString = totalFileSize > 0 ? ` (${formatFileSize(totalFileSize)})` : '';
    countDisplay.textContent = `${filteredPosts.length} posts ${sizeString} selected`;
    
    // Update preview divs with best matching post and furthest if wiggleRoom > 0
    if (filteredPosts.length > 0) {
      const bestPost = findBestMatchingPost(filteredPosts, x, y);
      previewImageContainer.innerHTML = '';
      
      // Helper function to size a preview div to fit container while maintaining aspect ratio
      const sizePreviewDiv = (div, post) => {
        const aspectRatio = post.aspectRatio ? (1 / post.aspectRatio) : 1;
        div.style.aspectRatio = aspectRatio.toString();
        
        // Calculate container dimensions (accounting for margin)
        const containerWidth = previewImageContainer.offsetWidth - 8;
        const containerHeight = previewImageContainer.offsetHeight - 8;
        
        // Calculate height if width-constrained
        const heightIfWidthConstrained = containerWidth / aspectRatio;
        
        // Determine which dimension to constrain
        if (heightIfWidthConstrained <= containerHeight) {
          // Width is the limiting factor
          div.style.width = 'calc(100% - 8px)';
          div.style.height = 'auto';
        } else {
          // Height is the limiting factor
          div.style.height = 'calc(100% - 8px)';
          div.style.width = 'auto';
        }
      };
      
      // Show best matching post
      const bestPreviewDiv = document.createElement('div');
      bestPreviewDiv.className = 'export-preview-img';
      previewImageContainer.appendChild(bestPreviewDiv);
      sizePreviewDiv(bestPreviewDiv, bestPost);
      
      // Show furthest X and Y posts if wiggleRoom > 0 and there are multiple posts
      if (wiggleRoom > 0 && filteredPosts.length > 1) {
        const furthestXPost = findFurthestMatchingPostByX(filteredPosts);
        const furthestXPreviewDiv = document.createElement('div');
        furthestXPreviewDiv.className = 'export-preview-img second';
        previewImageContainer.appendChild(furthestXPreviewDiv);
        sizePreviewDiv(furthestXPreviewDiv, furthestXPost);
        
        const furthestYPost = findFurthestMatchingPostByY(filteredPosts);
        const furthestYPreviewDiv = document.createElement('div');
        furthestYPreviewDiv.className = 'export-preview-img third';
        previewImageContainer.appendChild(furthestYPreviewDiv);
        sizePreviewDiv(furthestYPreviewDiv, furthestYPost);
      }
      
      const exportCountDisplay = document.createElement('p');
      exportCountDisplay.className = 'export-count-display';
      exportCountDisplay.textContent = `Total: ${filteredPosts.length}`;
      previewImageContainer.appendChild(exportCountDisplay);
    } else {
      previewImageContainer.innerHTML = '';
      previewImageContainer.textContent = 'No matching posts';
      previewImageContainer.style.color = 'var(--text-secondary)';
    }
  };

  // Function to toggle aspect ratio filter elements
  const toggleAspectRatioFilter = (enabled) => {
    if (enabled) {
      aspectRatioContent.classList.remove('filter-disabled');
    } else {
      aspectRatioContent.classList.add('filter-disabled');
    }
  };
  
  // Add checkbox event listener to toggle filter
  aspectRatioCheckbox.addEventListener('change', () => {
    toggleAspectRatioFilter(aspectRatioCheckbox.checked);
    updateExportCount();
  });
  
  // Initialize filters as disabled
  toggleAspectRatioFilter(false);

  // Function to toggle file type filter elements
  const toggleFileTypeFilter = (enabled) => {
    if (enabled) {
      fileTypeContent.classList.remove('filter-disabled');
    } else {
      fileTypeContent.classList.add('filter-disabled');
    }
  };

  // Add checkbox event listener to toggle file type filter
  fileTypeCheckbox.addEventListener('change', () => {
    toggleFileTypeFilter(fileTypeCheckbox.checked);
    updateExportCount();
  });

  // Add change listeners to individual file type checkboxes
  [imageCheckbox, gifCheckbox, videoCheckbox].forEach(checkbox => {
    checkbox.addEventListener('change', updateExportCount);
  });

  // Initialize file type filter as disabled
  toggleFileTypeFilter(false);

  // Function to toggle date filter elements
  const toggleDateFilter = (enabled) => {
    if (enabled) {
      dateContent.classList.remove('filter-disabled');
    } else {
      dateContent.classList.add('filter-disabled');
    }
  };

  // Add checkbox event listener to toggle date filter
  dateCheckbox.addEventListener('change', () => {
    toggleDateFilter(dateCheckbox.checked);
    updateExportCount();
  });

  // Add change listener to date input
  dateInput.addEventListener('change', updateExportCount);

  // Initialize date filter as disabled
  toggleDateFilter(false);

  // Function to toggle resolution filter elements
  const toggleResolutionFilter = (enabled) => {
    if (enabled) {
      resolutionContent.classList.remove('filter-disabled');
    } else {
      resolutionContent.classList.add('filter-disabled');
    }
  };

  // Add checkbox event listener to toggle resolution filter
  resolutionCheckbox.addEventListener('change', () => {
    toggleResolutionFilter(resolutionCheckbox.checked);
    updateExportCount();
  });

  // Add change listener to resolution dropdown
  resolutionDropdown.addEventListener('change', updateExportCount);

  // Initialize resolution filter as disabled
  toggleResolutionFilter(false);

  // Add checkbox event listener to crop filter
  cropCheckbox.addEventListener('change', updateExportCount);

  // Function to toggle output format filter elements
  const toggleOutputFormatFilter = (enabled) => {
    if (enabled) {
      outputFormatContent.classList.remove('filter-disabled');
    } else {
      outputFormatContent.classList.add('filter-disabled');
    }
  };

  // Add checkbox event listener to toggle output format filter
  outputFormatCheckbox.addEventListener('change', () => {
    toggleOutputFormatFilter(outputFormatCheckbox.checked);
    updateExportCount();
  });

  // Add change listeners to output format inputs
  widthInput.addEventListener('change', updateExportCount);
  heightInput.addEventListener('change', updateExportCount);

  // Initialize output format filter as disabled
  toggleOutputFormatFilter(false);

  // Function to toggle output file type filter elements
  const toggleOutputFileTypeFilter = (enabled) => {
    if (enabled) {
      outputFileTypeContent.classList.remove('filter-disabled');
    } else {
      outputFileTypeContent.classList.add('filter-disabled');
    }
  };

  // Add checkbox event listener to toggle output file type filter
  outputFileTypeCheckbox.addEventListener('change', () => {
    toggleOutputFileTypeFilter(outputFileTypeCheckbox.checked);
    updateExportCount();
  });

  // Add change listener to output file type dropdown
  outputFileTypeDropdown.addEventListener('change', updateExportCount);

  // Initialize output file type filter as disabled
  toggleOutputFileTypeFilter(false);

  xInput.addEventListener('input', updateExportCount);
  yInput.addEventListener('input', updateExportCount);
  
  let wiggleRoomTimeout;
  wiggleRoomSlider.addEventListener('input', () => {
    wiggleRoomValue.textContent = wiggleRoomSlider.value + '%';
    updateExportCount();
    
    clearTimeout(wiggleRoomTimeout);
    wiggleRoomTimeout = setTimeout(() => {
      updateExportCount();
    }, 200);
  });

  // Export button click handler
  exportButton.addEventListener('click', async () => {
    const x = parseFloat(xInput.value) || 0;
    const y = parseFloat(yInput.value) || 0;
    const wiggleRoom = parseInt(wiggleRoomSlider.value) / 100;
    
    const posts = Array.isArray(window.allDownloadedPosts) ? window.allDownloadedPosts : [];
    // Only apply aspect ratio filter if checkbox is enabled
    let filteredPosts = aspectRatioCheckbox.checked ? filterPostsByAspectRatio(posts, x, y, wiggleRoom) : posts;
    
    // Only apply file type filter if checkbox is enabled
    if (fileTypeCheckbox.checked) {
      const allowImage = imageCheckbox.checked;
      const allowGif = gifCheckbox.checked;
      const allowVideo = videoCheckbox.checked;
      filteredPosts = filterPostsByFileType(filteredPosts, allowImage, allowGif, allowVideo);
    }

    // Only apply date filter if checkbox is enabled
    if (dateCheckbox.checked) {
      filteredPosts = filterPostsByDate(filteredPosts, dateInput.value);
    }

    // Only apply resolution filter if checkbox is enabled
    if (resolutionCheckbox.checked) {
      const minHeight = parseInt(resolutionDropdown.value) || 0;
      filteredPosts = await filterPostsByResolution(filteredPosts, minHeight);
    }

    // Only apply crop filter if checkbox is enabled
    const shouldCrop = cropCheckbox.checked;
    if (shouldCrop) {
      filteredPosts = filterPostsForCrop(filteredPosts);
    }

    // If crop, output format, or output file type is enabled, remove videos and GIFs
    // since they can't be processed by image tools
    const needsImageOnly = shouldCrop || outputFormatCheckbox.checked || outputFileTypeCheckbox.checked;
    if (needsImageOnly) {
      const videoExtensions = ['mp4', 'webm', 'mkv', 'avi', 'mov', 'flv', 'wmv', 'm4v'];
      filteredPosts = filteredPosts.filter(post => {
        const ext = getFilenameFromUrl(post.imageUrl, post.id).split('.').pop().toLowerCase();
        const isVideo = videoExtensions.includes(ext);
        const isGif = ext === 'gif';
        return !isVideo && !isGif;
      });
    }
    
    if (filteredPosts.length === 0) {
      showToast('No posts match the current filter criteria','error');
      return;
    }

    // Select export folder - use last export folder as default
    const lastExportFolder = localStorage.getItem('booru-last-export-folder');
    const defaultFolder = lastExportFolder || window.downloadFolder || 'C:\\Downloads';
    let exportFolder;
    
    if (window.electronAPI?.selectFolder) {
      // Electron: use native folder-picker dialog
      exportFolder = await window.electronAPI.selectFolder(defaultFolder);
    } else {
      // Browser fallback: show a simple inline prompt modal
      if (typeof showFolderPrompt === 'function') {
        exportFolder = await showFolderPrompt(defaultFolder);
      } else {
        showToast('Export folder selection not available in browser mode', 'error');
        return;
      }
    }
    
    if (!exportFolder) return; // User cancelled
    
    // Save the selected folder for next time
    localStorage.setItem('booru-last-export-folder', exportFolder);

    // Reset button progress to 0 and disable button
    exportButtonProgress.style.width = '0%';
    exportButton.disabled = true;
    exportButton.style.opacity = '0.7';
    exportButton.style.cursor = 'not-allowed';

    try {
      // Create a dummy element for progress text (not used, but kept for performExport compatibility)
      const dummyProgressText = document.createElement('span');
      
      // If crop is enabled, we need the aspect ratio values
      let cropConfig = null;
      if (shouldCrop) {
        cropConfig = {
          x: x,
          y: y,
          wiggleRoom: wiggleRoom
        };
      }

      // If output format is enabled, we need the width and height values
      let outputFormatConfig = null;
      if (outputFormatCheckbox.checked) {
        const outputWidth = parseInt(widthInput.value);
        const outputHeight = parseInt(heightInput.value);
        if (outputWidth && outputWidth > 0 && outputHeight && outputHeight > 0) {
          outputFormatConfig = {
            width: outputWidth,
            height: outputHeight
          };
        }
      }

      // If output file type is enabled, we need the file type value
      let outputFileTypeConfig = null;
      if (outputFileTypeCheckbox.checked) {
        const fileType = outputFileTypeDropdown.value;
        if (fileType) {
          outputFileTypeConfig = {
            fileType: fileType
          };
        }
      }
      
      await performExport(filteredPosts, exportFolder, exportButtonProgress, dummyProgressText, cropConfig, outputFormatConfig, outputFileTypeConfig);
      // Update last export folder for next time
      localStorage.setItem('booru-last-export-folder', exportFolder);
      showToast(`Successfully exported ${filteredPosts.length} posts to:\n${exportFolder}`, 'success');
    } catch (error) {
      console.error('Export error:', error);
      showToast(`Export failed: ${error.message}`, 'error');
    } finally {
      exportButton.disabled = false;
      exportButton.style.opacity = '1';
      exportButton.style.cursor = 'pointer';
      exportButtonProgress.style.width = '0%';
    }
  });

  // Save/Restore Functions
  const saveExportSettings = () => {
    const settings = {
      // Aspect ratio section
      aspectRatioCheckbox: aspectRatioCheckbox.checked,
      xInput: xInput.value,
      yInput: yInput.value,
      wiggleRoomSlider: wiggleRoomSlider.value,
      cropCheckbox: cropCheckbox.checked,
      
      // File type section
      fileTypeCheckbox: fileTypeCheckbox.checked,
      imageCheckbox: imageCheckbox.checked,
      gifCheckbox: gifCheckbox.checked,
      videoCheckbox: videoCheckbox.checked,
      
      // Date section
      dateCheckbox: dateCheckbox.checked,
      dateInput: dateInput.value,
      
      // Resolution section
      resolutionCheckbox: resolutionCheckbox.checked,
      resolutionDropdown: resolutionDropdown.value,
      
      // Output format section
      outputFormatCheckbox: outputFormatCheckbox.checked,
      widthInput: widthInput.value,
      heightInput: heightInput.value,
      
      // Output file type section
      outputFileTypeCheckbox: outputFileTypeCheckbox.checked,
      outputFileTypeDropdown: outputFileTypeDropdown.value
    };
    localStorage.setItem('booru-export-settings', JSON.stringify(settings));
  };

  const restoreExportSettings = () => {
    const saved = localStorage.getItem('booru-export-settings');
    if (!saved) return;
    
    try {
      const settings = JSON.parse(saved);
      
      // Restore aspect ratio section
      if (settings.aspectRatioCheckbox !== undefined) {
        aspectRatioCheckbox.checked = settings.aspectRatioCheckbox;
        toggleAspectRatioFilter(settings.aspectRatioCheckbox);
      }
      if (settings.xInput) xInput.value = settings.xInput;
      if (settings.yInput) yInput.value = settings.yInput;
      if (settings.wiggleRoomSlider) {
        wiggleRoomSlider.value = settings.wiggleRoomSlider;
        wiggleRoomValue.textContent = settings.wiggleRoomSlider + '%';
      }
      if (settings.cropCheckbox !== undefined) cropCheckbox.checked = settings.cropCheckbox;
      
      // Restore file type section
      if (settings.fileTypeCheckbox !== undefined) {
        fileTypeCheckbox.checked = settings.fileTypeCheckbox;
        toggleFileTypeFilter(settings.fileTypeCheckbox);
      }
      if (settings.imageCheckbox !== undefined) imageCheckbox.checked = settings.imageCheckbox;
      if (settings.gifCheckbox !== undefined) gifCheckbox.checked = settings.gifCheckbox;
      if (settings.videoCheckbox !== undefined) videoCheckbox.checked = settings.videoCheckbox;
      
      // Restore date section
      if (settings.dateCheckbox !== undefined) {
        dateCheckbox.checked = settings.dateCheckbox;
        toggleDateFilter(settings.dateCheckbox);
      }
      if (settings.dateInput) dateInput.value = settings.dateInput;
      
      // Restore resolution section
      if (settings.resolutionCheckbox !== undefined) {
        resolutionCheckbox.checked = settings.resolutionCheckbox;
        toggleResolutionFilter(settings.resolutionCheckbox);
      }
      if (settings.resolutionDropdown) resolutionDropdown.value = settings.resolutionDropdown;
      
      // Restore output format section
      if (settings.outputFormatCheckbox !== undefined) {
        outputFormatCheckbox.checked = settings.outputFormatCheckbox;
        toggleOutputFormatFilter(settings.outputFormatCheckbox);
      }
      if (settings.widthInput) widthInput.value = settings.widthInput;
      if (settings.heightInput) heightInput.value = settings.heightInput;
      
      // Restore output file type section
      if (settings.outputFileTypeCheckbox !== undefined) {
        outputFileTypeCheckbox.checked = settings.outputFileTypeCheckbox;
        toggleOutputFileTypeFilter(settings.outputFileTypeCheckbox);
      }
      if (settings.outputFileTypeDropdown) outputFileTypeDropdown.value = settings.outputFileTypeDropdown;
    } catch (e) {
      console.error('Failed to restore export settings:', e);
    }
  };

  // Add save listeners to all controls
  [aspectRatioCheckbox, xInput, yInput, wiggleRoomSlider, cropCheckbox, 
   fileTypeCheckbox, imageCheckbox, gifCheckbox, videoCheckbox,
   dateCheckbox, dateInput, resolutionCheckbox, resolutionDropdown,
   outputFormatCheckbox, widthInput, heightInput,
   outputFileTypeCheckbox, outputFileTypeDropdown].forEach(element => {
    element.addEventListener('change', saveExportSettings);
    element.addEventListener('input', saveExportSettings);
  });

  // Initial count update
  updateExportCount();
  
  // Restore previously saved settings
  restoreExportSettings();
  
  // Update count after restoring to reflect restored values
  updateExportCount();
}

function renderDownloadsOutputPreview() {
  const outputImage = document.getElementById('mosaic-output');
  const inputImage = document.getElementById('mosaic-input');
  
  const width = inputImage.getBoundingClientRect().width;
  const height = inputImage.getBoundingClientRect().height;

  const ratioX = inputImage.naturalWidth;
  const ratioY = inputImage.naturalHeight;

  const tileSize = document.getElementById('tile-size-input').value || 80;
  
  outputImage.style.width = width + 'px';
  outputImage.style.height = height + 'px';

  outputImage.parentElement.style.backgroundColor = 'var(--bg-darkest)';
  
  const tilesX = Math.round(ratioX / tileSize);
  const tilesY = Math.round(ratioY / tileSize);
  
  const tileWidth = width / tilesX;
  const tileHeight = height / tilesY;
  
  // Clear previous content
  outputImage.innerHTML = '';
  
  // Get the CSS color values
  const root = document.documentElement;
  const darkColor = getComputedStyle(root).getPropertyValue('--surface-darkest').trim();
  const darkestColor = getComputedStyle(root).getPropertyValue('--bg-dark').trim();
  
  // Create SVG for checkerboard pattern
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', width);
  svg.setAttribute('height', height);
  svg.style.display = 'block';
  
  for (let y = 0; y < tilesY; y++) {
    for (let x = 0; x < tilesX; x++) {
      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', x * tileWidth);
      rect.setAttribute('y', y * tileHeight);
      rect.setAttribute('width', tileWidth);
      rect.setAttribute('height', tileHeight);
      
      // Checkerboard pattern: alternate colors
      const isEven = (x + y) % 2 === 0;
      rect.setAttribute('fill', isEven ? darkColor : darkestColor);
      
      svg.appendChild(rect);
    }
  }
  
  outputImage.appendChild(svg);
}

function renderDownloadsStatsChart() {
  if (typeof Chart === 'undefined') return;

  const canvas = document.getElementById('downloads-source-artist-chart');
  if (!canvas) return;

  // Always use ALL downloaded posts, not filtered by search
  const posts = Array.isArray(window.allDownloadedPosts) ? window.allDownloadedPosts : [];
  
  // Initialize cache if needed
  if (!window._chartsRenderCache) {
    window._chartsRenderCache = {};
  }
  
  // Skip re-render only if:
  // 1. Post count hasn't changed
  // 2. Chart exists AND is connected to the current canvas element
  if (window._chartsRenderCache.statsChartPostCount === posts.length && 
      window.downloadsSourceArtistChart && 
      window.downloadsSourceArtistChart.canvas === canvas) {
    return;
  }
  
  // Destroy old chart if it exists
  if (window.downloadsSourceArtistChart) {
    window.downloadsSourceArtistChart.destroy();
    window.downloadsSourceArtistChart = null;
  }

  if (!posts.length) {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    window._chartsRenderCache.statsChartPostCount = 0;
    return;
  }
  
  // Update cache with current post count
  window._chartsRenderCache.statsChartPostCount = posts.length;

  // Use optimized aggregation with caching - only aggregates once
  const aggregated = aggregateChartDataFast(posts);
  const { sources, artists, sourceArtistCounts, artistTotals } = aggregated.statsData;

  const palette = [
    '#ff5a5f', '#ffb400', '#00a699', '#7b0051', '#3b8ea5', '#ff6f61', '#7fc8a9', '#f5a623', '#6f4a8e', '#ef476f',
    '#06d6a0', '#118ab2', '#ffd166', '#073b4c', '#ff9f1c', '#2ec4b6', '#e71d36', '#3a86ff', '#ffbe0b', '#8ac926'
  ];

  const datasets = artists.map((artist, index) => ({
    label: artist,
    data: sources.map(source => sourceArtistCounts[source][artist] || 0),
    backgroundColor: palette[index % palette.length],
    borderWidth: 0
  }));

  const chartData = {
    labels: sources,
    datasets
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: false
      },
      tooltip: {
        mode: 'index',
        intersect: false,
        filter: (tooltipItem) => {
          return tooltipItem.parsed?.y > 0;
        },
        itemSort: (a, b) => {
          return (b.parsed?.y || 0) - (a.parsed?.y || 0);
        }
      }
    },
    scales: {
      x: {
        stacked: true
      },
      y: {
        stacked: true,
        beginAtZero: true,
        ticks: {
          precision: 0
        }
      }
    }
  };

  const ctx = canvas.getContext('2d');
  window.downloadsSourceArtistChart = new Chart(ctx, {
    type: 'bar',
    data: chartData,
    options: chartOptions
  });
}

function renderDownloadsActivityChart() {
  if (typeof Chart === 'undefined') return;

  const canvas = document.getElementById('downloads-activity-chart');
  if (!canvas) return;

  // Always use ALL downloaded posts, not filtered by search
  const posts = Array.isArray(window.allDownloadedPosts) ? window.allDownloadedPosts : [];
  
  // Initialize cache if needed
  if (!window._chartsRenderCache) {
    window._chartsRenderCache = {};
  }
  
  // Skip re-render only if:
  // 1. Post count hasn't changed
  // 2. Chart exists AND is connected to the current canvas element
  if (window._chartsRenderCache.activityChartPostCount === posts.length && 
      window.downloadsActivityChart && 
      window.downloadsActivityChart.canvas === canvas) {
    return;
  }
  
  // Destroy old chart if it exists
  if (window.downloadsActivityChart) {
    window.downloadsActivityChart.destroy();
    window.downloadsActivityChart = null;
  }

  if (!posts.length) {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    window._chartsRenderCache.activityChartPostCount = 0;
    return;
  }
  
  // Update cache with current post count
  window._chartsRenderCache.activityChartPostCount = posts.length;

  // Use optimized aggregation with caching - only aggregates once
  const aggregated = aggregateChartDataFast(posts);
  const { dates: sortedDates, counts: activityCounts } = aggregated.activityData;

  const chartData = {
    labels: sortedDates,
    datasets: [{
      label: 'Downloads',
      data: activityCounts,
      backgroundColor: '#3b8ea5',
      borderWidth: 0
    }]
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: false
      },
      tooltip: {
        mode: 'index',
        intersect: false
      }
    },
    scales: {
      x: {
        beginAtZero: true,
        ticks: {
          display: false
        }
      },
      y: {
        beginAtZero: true,
        ticks: {
          precision: 0
        }
      }
    }
  };

  const ctx = canvas.getContext('2d');
  window.downloadsActivityChart = new Chart(ctx, {
    type: 'bar',
    data: chartData,
    options: chartOptions
  });
}

function renderDownloadsFileTypeChart() {
  if (typeof Chart === 'undefined') return;

  const canvas = document.getElementById('downloads-filetype-chart');
  if (!canvas) return;

  const posts = Array.isArray(window.allDownloadedPosts) ? window.allDownloadedPosts : [];
  
  // Initialize cache if needed
  if (!window._chartsRenderCache) {
    window._chartsRenderCache = {};
  }
  
  // Skip re-render only if:
  // 1. Post count hasn't changed
  // 2. Chart exists AND is connected to the current canvas element
  if (window._chartsRenderCache.fileTypeChartPostCount === posts.length && 
      window.downloadsFileTypeChart && 
      window.downloadsFileTypeChart.canvas === canvas) {
    return;
  }
  
  // Destroy old chart if it exists
  if (window.downloadsFileTypeChart) {
    window.downloadsFileTypeChart.destroy();
    window.downloadsFileTypeChart = null;
  }

  if (!posts.length) {
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    window._chartsRenderCache.fileTypeChartPostCount = 0;
    return;
  }
  
  // Update cache with current post count
  window._chartsRenderCache.fileTypeChartPostCount = posts.length;

  // Use optimized aggregation with caching - only aggregates once
  const aggregated = aggregateChartDataFast(posts);
  const { types: labels, counts: typeCounts } = aggregated.fileTypeData;
  const data = labels.map(label => typeCounts[label]);
  const total = data.reduce((sum, value) => sum + value, 0);
  const palette = [
    '#ff5a5f', '#ffb400', '#00a699', '#7b0051', '#3b8ea5', '#ff6f61', '#7fc8a9', '#f5a623', '#6f4a8e', '#ef476f',
    '#06d6a0', '#118ab2', '#ffd166', '#073b4c', '#ff9f1c', '#2ec4b6', '#e71d36', '#3a86ff', '#ffbe0b', '#8ac926'
  ];

  const chartData = {
    labels,
    datasets: [{
      data,
      backgroundColor: labels.map((_, index) => palette[index % palette.length]),
      borderWidth: 0
    }]
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'right',
        labels: {
          boxWidth: 18,
          padding: 8,
          usePointStyle: true
        }
      },
      tooltip: {
        callbacks: {
          label: (context) => {
            const count = context.parsed || 0;
            const label = context.label || 'unknown';
            const pct = total ? ((count / total) * 100).toFixed(1) : '0.0';
            return `${label}: ${count} (${pct}%)`;
          }
        }
      }
    }
  };

  const ctx = canvas.getContext('2d');
  window.downloadsFileTypeChart = new Chart(ctx, {
    type: 'pie',
    data: chartData,
    options: chartOptions
  });
}

function renderDownloadsTags() {
  const container = document.getElementById('downloads-tags-container');
  if (!container) return;

  const posts = Array.isArray(window.allDownloadedPosts) ? window.allDownloadedPosts : [];
  const tagCounts = {};

  posts.forEach(post => {
    let tags = post.tags;
    if (typeof tags === 'string') {
      tags = tags.split(/\s+/);
    }
    if (!Array.isArray(tags)) return;

    tags.forEach(tag => {
      const normalizedTag = String(tag || '').trim();
      if (!normalizedTag) return;
      tagCounts[normalizedTag] = (tagCounts[normalizedTag] || 0) + 1;
    });
  });

  const topTags = Object.entries(tagCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 30);

  container.innerHTML = '';
  topTags.forEach(([tag, count]) => {
    const p = document.createElement('p');
    p.className = 'tag';
    p.textContent = `${tag} `;
    const countEl = document.createElement('b');
    countEl.textContent = count;
    p.appendChild(countEl);
    container.appendChild(p);
  });
}

window.renderDownloadsTags = renderDownloadsTags;
window.renderDownloadsActivityChart = renderDownloadsActivityChart;

function updateArtistFilter() {
  const controlBar = document.querySelector('header.control-bar.booru-control-bar');
  const leftControls = controlBar?.querySelector('.booru-control-left');
  if (!leftControls) return;

  const searchInput = document.getElementById('search-filter-input');
  const posts = Array.isArray(window.allDownloadedPosts) ? window.allDownloadedPosts : [];
  const artistSelect = document.getElementById('downloads-artist-select') || document.createElement('select');
  artistSelect.id = 'downloads-artist-select';
  artistSelect.classList.add('js-example-basic-single');
  artistSelect.style.color = 'var(--text-primary)';
  artistSelect.style.width = '100%';

  if (typeof $ !== 'undefined' && $.fn.select2 && $(artistSelect).hasClass('select2-hidden-accessible')) {
    $(artistSelect).select2('destroy');
  }
  if (artistSelect._downloadsArtistChangeListener) {
    artistSelect.removeEventListener('change', artistSelect._downloadsArtistChangeListener);
    artistSelect._downloadsArtistChangeListener = null;
  }

  artistSelect.innerHTML = '';
  const defaultOption = document.createElement('option');
  defaultOption.value = '';
  defaultOption.textContent = '-';
  artistSelect.appendChild(defaultOption);

  const artistCounts = {};
  posts.forEach(post => {
    const artist = Array.isArray(post.artist)
      ? post.artist.join(' ')
      : post.artist || post.author || 'Unknown';
    artistCounts[artist] = (artistCounts[artist] || 0) + 1;
  });

  Object.keys(artistCounts)
    .sort((a, b) => {
      const countDiff = artistCounts[b] - artistCounts[a];
      return countDiff !== 0 ? countDiff : a.localeCompare(b);
    })
    .forEach(artist => {
      const option = document.createElement('option');
      option.value = artist;
      option.text = artist;
      option.dataset.count = artistCounts[artist];
      artistSelect.appendChild(option);
    });

  function formatArtistOption(option) {
    if (!option.id) return option.text;
    const count = option.element?.dataset?.count;
    const artist = option.text || '';
    const countHtml = count ? ` <span class="artist-count">${count}</span>` : '';
    return `<span class="artist-tag">${artist}</span>${countHtml}`;
  }

  function formatArtistSelection(option) {
    if (!option.id) return option.text;
    return formatArtistOption(option);
  }

  function handleArtistSelection(selectedArtist) {
    if (!searchInput) return;
    searchInput.value = selectedArtist;
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    searchInput.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  leftControls.querySelectorAll('.control-section-artist').forEach(el => el.remove());
  const artistSection = document.createElement('div');
  artistSection.className = 'control-section control-section-artist control-section';
  artistSection.appendChild(artistSelect);
  const searchSection = leftControls.querySelector('.control-section-search');
  if (searchSection && searchSection.parentNode === leftControls) {
    leftControls.insertBefore(artistSection, searchSection.nextSibling);
  } else {
    leftControls.appendChild(artistSection);
  }

  if (typeof $ !== 'undefined' && $.fn.select2) {
    $(artistSelect).select2({
      width: 'resolve',
      templateResult: formatArtistOption,
      templateSelection: formatArtistSelection,
      escapeMarkup: markup => markup
    }).on('select2:select', function (e) {
      const selectedArtist = e.params?.data?.id || $(this).val();
      handleArtistSelection(selectedArtist);
    });
  } else {
    const artistChangeHandler = () => handleArtistSelection(artistSelect.value);
    artistSelect.addEventListener('change', artistChangeHandler);
    artistSelect._downloadsArtistChangeListener = artistChangeHandler;
  }
}


function updateSourceFilter() {
  const controlBar = document.querySelector('header.control-bar.booru-control-bar');
  const leftControls = controlBar?.querySelector('.booru-control-left');
  if (!leftControls) return;

  const searchInput = document.getElementById('search-filter-input');
  const posts = Array.isArray(window.allDownloadedPosts) ? window.allDownloadedPosts : [];
  const sourceCounts = {};

  posts.forEach(post => {
    const source = (post.source || 'Unknown').toString();
    sourceCounts[source] = (sourceCounts[source] || 0) + 1;
  });

  const sources = Object.entries(sourceCounts)
    .map(([source, count]) => ({ source, count }))
    .sort((a, b) => {
      const diff = b.count - a.count;
      return diff !== 0 ? diff : a.source.localeCompare(b.source);
    });

  leftControls.querySelectorAll('.control-section-source').forEach(el => el.remove());

  if (!sources.length) return;

  const sourceSelect = document.getElementById('downloads-source-select') || document.createElement('select');
  sourceSelect.id = 'downloads-source-select';
  sourceSelect.classList.add('js-example-basic-single');
  sourceSelect.style.color = 'var(--text-primary)';
  sourceSelect.style.width = '100%';

  if (typeof $ !== 'undefined' && $.fn.select2 && $(sourceSelect).hasClass('select2-hidden-accessible')) {
    $(sourceSelect).select2('destroy');
  }
  if (sourceSelect._downloadsSourceChangeListener) {
    sourceSelect.removeEventListener('change', sourceSelect._downloadsSourceChangeListener);
    sourceSelect._downloadsSourceChangeListener = null;
  }

  sourceSelect.innerHTML = '';
  const sourceDefault = document.createElement('option');
  sourceDefault.value = '';
  sourceDefault.textContent = '-';
  sourceSelect.appendChild(sourceDefault);

  sources.forEach(sourceEntry => {
    const option = document.createElement('option');
    option.value = sourceEntry.source;
    option.text = sourceEntry.source;
    option.dataset.count = sourceEntry.count;
    sourceSelect.appendChild(option);
  });

  const currentSource = searchInput?.dataset?.downloadsSource || '';
  if (currentSource) {
    sourceSelect.value = currentSource;
  }

  function formatSourceOption(option) {
    if (!option.id) return option.text;
    const count = option.element?.dataset?.count;
    const sourceName = option.text || '';
    const countHtml = count ? ` <span class="artist-count">${count}</span>` : '';
    return `<span class="artist-tag">${sourceName}</span>${countHtml}`;
  }

  function formatSourceSelection(option) {
    if (!option.id) return option.text;
    return formatSourceOption(option);
  }

  function handleSourceSelection(selectedSource) {
    if (!searchInput) return;
    if (selectedSource) {
      searchInput.dataset.downloadsSource = selectedSource;
    } else {
      delete searchInput.dataset.downloadsSource;
    }
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
  }

  leftControls.querySelectorAll('.control-section-source').forEach(el => el.remove());
  const sourceSection = document.createElement('div');
  sourceSection.className = 'control-section control-section-source control-section';
  sourceSection.appendChild(sourceSelect);
  const searchSection = leftControls.querySelector('.control-section-search');
  if (searchSection && searchSection.parentNode === leftControls) {
    leftControls.insertBefore(sourceSection, searchSection.nextSibling);
  } else {
    leftControls.appendChild(sourceSection);
  }

  if (typeof $ !== 'undefined' && $.fn.select2) {
    $(sourceSelect).select2({
      width: 'resolve',
      templateResult: formatSourceOption,
      templateSelection: formatSourceSelection,
      escapeMarkup: markup => markup
    }).on('select2:select', function (e) {
      const selected = e.params?.data?.id || $(this).val();
      handleSourceSelection(selected);
      document.getElementById('reload-booru-btn')?.dispatchEvent(new Event('click', { bubbles: true }));
      document.getElementById('reload-booru-btn')?.dispatchEvent(new Event('blur', { bubbles: true }));
    });
  } else {
    const sourceChangeHandler = () => handleSourceSelection(sourceSelect.value);
    sourceSelect.addEventListener('change', sourceChangeHandler);
    sourceSelect._downloadsSourceChangeListener = sourceChangeHandler;
  }
}


// Expose filter helpers globally so they can be called outside showDownloadsGallery.
window.updateArtistFilter = updateArtistFilter;
window.updateSourceFilter = updateSourceFilter;

function updateDownloadFolderDisplay() {
  const btn = document.getElementById('select-download-folder-btn');
  if (btn && window.downloadFolder) {
    btn.title = `Download folder: ${window.downloadFolder}`;
    btn.style.color = 'var(--accent)';
  }
}

let searchHandlerTimeout = null;

function getDownloadsDateSortOrder() {
  if (window.sessionDownloadsDateSortOrder !== undefined) {
    return window.sessionDownloadsDateSortOrder;
  }
  const saved = localStorage.getItem('downloadsDateSortOrder');
  if (saved === 'asc' || saved === 'desc') {
    window.sessionDownloadsDateSortOrder = saved;
    return saved;
  }
  window.sessionDownloadsDateSortOrder = 'desc';
  return 'desc';
}

function setDownloadsDateSortOrder(order) {
  if (order !== 'asc' && order !== 'desc') {
    return;
  }
  window.sessionDownloadsDateSortOrder = order;
  localStorage.setItem('downloadsDateSortOrder', order);
}

function sortDownloadedPosts(posts) {
  if (!Array.isArray(posts)) return posts;
  const order = getDownloadsDateSortOrder();
  posts.sort((a, b) => {
    const dateA = a.downloadedAt || 0;
    const dateB = b.downloadedAt || 0;
    return order === 'asc' ? dateA - dateB : dateB - dateA;
  });
  return posts;
}

// Function to show homepage gallery (basic booru window without search and source)
async function showHomepage(forceReload = false) {
  if (window.isViewingHomepage && !forceReload) return; // Already on homepage

  const booruGallery = document.getElementById('booru-gallery');

  const downloadsShuffleBtn = document.getElementById('downloads-shuffle-btn');
  if (downloadsShuffleBtn) {
    downloadsShuffleBtn.remove();
  }

  const downloadsArtistSortBtn = document.getElementById('downloads-sort-artist-btn');
  if (downloadsArtistSortBtn) {
    downloadsArtistSortBtn.style.display = 'none';
  }

  const aiFilterBtn = document.getElementById('ai-filter-toggle');
  if (aiFilterBtn) {
    aiFilterBtn.style.display = 'none';
  }
  
  // Remove downloads sidebar if it exists
  const downloadsSidebar = document.getElementById('downloads-sidebar');
  if (downloadsSidebar) {
    downloadsSidebar.remove();
  }
  
  // Hide scroller if visible
  const scrollerContent = document.getElementById('scroller-content');
  if (scrollerContent) {
    scrollerContent.style.display = 'none';
  }
  
  // Show booru content
  const booruContent = document.getElementById('booru-content');
  if (booruContent) {
    booruContent.style.display = 'block';
  }
  
  window.isViewingHomepage = true;
  window.isViewingDownloadsGallery = false;
  window.isViewingScroller = false;
  window.hasMoreResults = true; // Enable load-more-icon for homepage pagination
  activeTabId = null;
  
  const showHomepageBtn = document.getElementById('show-homepage-btn');
  const showDownloadsBtn = document.getElementById('show-downloads-gallery-btn');
  const showScrollerBtn = document.getElementById('show-scroller-btn');
  
  // Set homepage button active, remove active from downloads and scroller and all booru tabs
  if (showHomepageBtn) showHomepageBtn.classList.add('active');
  if (showDownloadsBtn) showDownloadsBtn.classList.remove('active');
  if (showScrollerBtn) showScrollerBtn.classList.remove('active');
  document.querySelectorAll('.booru-tab-item.active').forEach(tab => tab.classList.remove('active'));
  
  // Set up control bar for homepage mode
  updateControlBar('homepage');
  
  // Clear gallery and remove downloads-gallery class
  booruGallery.classList.remove('downloads-gallery');
  booruGallery.innerHTML = '';
  
  // Reset homepage state
  window.booruPosts = [];
  
  // Load posts from homepage table (without fetching new posts)
  await loadHomepagePosts();

  // Show load-more-icon
  const gallery = document.getElementById('gallery-wrapper');
  if (gallery) {
    if (document.getElementById('load-more-icon') == null) {
      const loadMore = document.createElement('div');
      loadMore.id = 'load-more-icon';
      loadMore.innerHTML = '<i class="fa-solid fa-ellipsis" style="color: var(--text-secondary); font-size: 30px;"></i>';
      loadMore.style.cssText = 'display: flex; opacity: 1; justify-content: center; align-items: center; padding: 20px;';
      gallery.appendChild(loadMore);
    }
  }
  
  // Save state
  if (window.debouncedSave) window.debouncedSave();
}

/**
 * Centralized control bar update function
 * Manages the booru-control-bar visibility and content based on the current view mode
 * 
 * Modes:
 * - 'normal_tab': Full booru browser controls (search, sort, limit, size, source)
 * - 'downloads': Downloads gallery controls (search, sort, limit, artist, source, date, media-type)
 * - 'homepage': Homepage view controls (minimal - primary buttons + counter)
 * - 'scroller': Scroller view controls (minimal - primary buttons + reload/ai-filter)
 */
function updateControlBar(viewMode = 'normal_tab') {
  const controlBar = document.querySelector('header.control-bar.booru-control-bar');
  if (!controlBar) return;

  // Always show the control bar for any view mode
  controlBar.style.display = 'flex';

  // Get all control sections for easy reference
  const primarySection = controlBar.querySelector('.control-section-primary');
  const searchControl = controlBar.querySelector('.control-section-search');
  const sortControl = controlBar.querySelector('.control-section-sort');
  const limitControl = controlBar.querySelector('.control-section-limit');
  const sliderControl = controlBar.querySelector('.control-section-slider');
  const artistControl = controlBar.querySelector('.control-section-artist');
  const sourceControl = controlBar.querySelector('.control-section-source');
  const booruTabDescriptor = document.getElementById('booru-tab-descriptor');
  const downloadsDateSortControl = controlBar.querySelector('.control-section-downloads-date-order');
  const downloadsMediaTypeControl = controlBar.querySelector('.control-section-downloads-media-type');
  const resetAlgorithmSection = controlBar.querySelector('.control-section-reset-algorithm');
  const searchFavorite = document.getElementById('search-favorite');
  const aiFilterBtn = primarySection.querySelector('#ai-filter-toggle');
  const galleryQualityToggle = controlBar.querySelector('#gallery-quality-toggle');
  const selectDownloadFolderBtn = document.getElementById('select-download-folder-btn');

  const booruControlLeft = controlBar.querySelector('.booru-control-left');
  const booruControlRight = controlBar.querySelector('.booru-control-right');

  // Step 1: Hide all controls by default
  [primarySection, aiFilterBtn, galleryQualityToggle, searchControl, searchFavorite, sortControl, limitControl, sliderControl, artistControl, sourceControl, booruTabDescriptor, downloadsDateSortControl, downloadsMediaTypeControl, resetAlgorithmSection]
    .forEach(control => {
      if (control) control.style.display = 'none';
    });
  
  // Also hide downloads rating control
  const downloadsRatingControl = controlBar.querySelector('.control-section-downloads-rating');
  if (downloadsRatingControl) {
    downloadsRatingControl.style.display = 'none';
  }

  if (booruControlRight) {
    // Only hide direct children, not all descendants (to avoid hiding icons inside buttons)
    booruControlRight.querySelectorAll(':scope > *').forEach(el => {
      el.style.display = 'none';
    });
  }

  // Step 2: Apply mode-specific controls
  switch (viewMode) {
    case 'normal_tab':
      // Full booru browser: primary buttons, search, sort, limit, size slider, source select
      if (primarySection) primarySection.style.display = '';
      if (searchControl) searchControl.style.display = '';
      if (sortControl) sortControl.style.display = '';
      if (limitControl) limitControl.style.display = '';
      if (sliderControl) sliderControl.style.display = '';
      if (aiFilterBtn) aiFilterBtn.style.display = '';
      if (galleryQualityToggle) galleryQualityToggle.style.display = '';
      if (booruControlRight) {
        booruControlRight.style.display = '';
        booruControlRight.querySelectorAll('*').forEach(el => el.style.display = '');
      }
      if (searchFavorite) searchFavorite.style.display = '';
      break;

    case 'downloads':
      // Downloads gallery: primary buttons, search, sort, limit, artist, source, date, media-type
      if (primarySection) primarySection.style.display = '';
      if (searchControl) searchControl.style.display = '';
      if (limitControl) limitControl.style.display = '';
      if (limitControl) limitControl.style.display = '';
      if (sliderControl) sliderControl.style.display = '';
      
      // Create date sort section if it doesn't exist
      if (!downloadsDateSortControl && booruControlLeft) {
        const dateSection = document.createElement('div');
        dateSection.className = 'control-section control-select control-section-downloads-date-order';
        dateSection.innerHTML = `
          <div class="section-label">Date</div>
          <select id="downloads-date-sort-select" class="select-minimal">
            <option value="desc">Newest</option>
            <option value="asc">Oldest</option>
          </select>
        `;
        const searchSection = booruControlLeft.querySelector('.control-section-search');
        booruControlLeft.insertBefore(dateSection, searchSection?.nextSibling || null);
      }
      if (downloadsDateSortControl) downloadsDateSortControl.style.display = '';

      // Create media type section if it doesn't exist
      if (!downloadsMediaTypeControl && booruControlLeft) {
        const mediaTypeSection = document.createElement('div');
        mediaTypeSection.className = 'control-section control-section-downloads-media-type';
        mediaTypeSection.innerHTML = `
          <div class="section-label">MEDIA</div>
          <button id="media-type-image" class="media-type-btn" data-media-type="image" title="Images"></button>
          <button id="media-type-video" class="media-type-btn" data-media-type="video" title="Videos"></button>
          <button id="media-type-gif" class="media-type-btn" data-media-type="gif" title="Animations"></button>
        `;
        const searchSection = booruControlLeft.querySelector('.control-section-search');
        if (searchSection) {
          booruControlLeft.insertBefore(mediaTypeSection, searchSection.nextSibling);
        } else {
          booruControlLeft.appendChild(mediaTypeSection);
        }
      }
      if (downloadsMediaTypeControl) downloadsMediaTypeControl.style.display = '';

      // Create rating filter section with star buttons if it doesn't exist
      const downloadsRatingControl = controlBar.querySelector('.control-section-downloads-rating');
      if (!downloadsRatingControl && booruControlLeft) {
        const ratingSection = document.createElement('div');
        ratingSection.className = 'control-section control-section-downloads-rating';
        ratingSection.innerHTML = `
          <div class="section-label">Rating</div>
          <div class="rating-filter-stars" style="display: flex">
            <button class="rating-filter-star select-all" data-rating="all" title="All ratings" style="color: #999;">All</button>
            <button class="rating-filter-star" data-rating="1" title="≥1 star"><i class="fas fa-star"></i></button>
            <button class="rating-filter-star" data-rating="2" title="≥2 stars"><i class="fas fa-star"></i></button>
            <button class="rating-filter-star" data-rating="3" title="≥3 stars"><i class="fas fa-star"></i></button>
            <button class="rating-filter-star" data-rating="4" title="≥4 stars"><i class="fas fa-star"></i></button>
            <button class="rating-filter-star" data-rating="5" title="5 stars"><i class="fas fa-star"></i></button>
          </div>
        `;
        const searchSection = booruControlLeft.querySelector('.control-section-search');
        if (searchSection) {
          booruControlLeft.insertBefore(ratingSection, searchSection.nextSibling);
        } else {
          booruControlLeft.appendChild(ratingSection);
        }
      }
      const downloadsRatingControlElement = controlBar.querySelector('.control-section-downloads-rating');
      if (downloadsRatingControlElement) downloadsRatingControlElement.style.display = '';

      if (artistControl) artistControl.style.display = '';
      if (sourceControl) sourceControl.style.display = '';

      // Show only specific buttons in primary section
      if (primarySection) {
        const reloadBtn = primarySection.querySelector('#reload-booru-btn');
        primarySection.querySelectorAll('button').forEach(btn => {
          btn.style.display = 'none';
        });
        if (reloadBtn) reloadBtn.style.display = '';
      }

      // Hide gallery quality toggle and sort section
      if (galleryQualityToggle) galleryQualityToggle.style.display = 'none';
      if (sortControl) sortControl.style.display = 'none';

      // Show download folder button
      if (selectDownloadFolderBtn) {
        selectDownloadFolderBtn.style.display = '';
      }
      break;

    case 'homepage':
      // Homepage: only primary buttons (reload + ai-filter), hide search and other controls
      if (primarySection) primarySection.style.display = '';
      if (sliderControl) sliderControl.style.display = '';
      if (resetAlgorithmSection) resetAlgorithmSection.style.display = '';
      if (booruTabDescriptor) {
        // Check setting before displaying
        const showDescriptor = getSettingForDescriptor();
        if (showDescriptor)
          booruTabDescriptor.style.display = '';
        else 
          booruTabDescriptor.style.display = 'none';
        booruTabDescriptor.innerHTML = '<button id="close-booru-descriptor" title="Hide descriptor"><i class="fa-solid fa-x"></i></button><h1>My Feed</h1><p>Discover the new posts, you may have missed, from artists you enjoy.</p><p>Recommendations are influenced by your download ratio of said artists.</p><p>Press the "Reset Algorithm" button if your feed is empty or not personalized enough.</p>';
        
        // Add click handler to close button
        const closeBtn = booruTabDescriptor.querySelector('#close-booru-descriptor');
        if (closeBtn) {
          closeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            // Save setting to not show descriptor again
            saveDescriptorVisibilitySetting(false);
            const checkbox = document.getElementById('show-descriptor-enabled');
            if (checkbox) {
              checkbox.checked = false;
            }
          });
        }

        // Show download folder button
        if (selectDownloadFolderBtn) {
          setTimeout(() => {
            selectDownloadFolderBtn.style.display = '';
          }, 200);
        }
      }
      
      if (galleryQualityToggle) galleryQualityToggle.style.display = '';

      // Add reset algorithm button if it doesn't exist
      const resetAlgorithmBtn = document.getElementById('reset-algorithm-btn');
      if (!resetAlgorithmBtn && booruControlLeft) {
        const resetSection = document.createElement('div');
        resetSection.className = 'control-section control-section-reset-algorithm';
        resetSection.innerHTML = '<button id="reset-algorithm-btn" class="control-button" title="Reset Algorithm">Reset Algorithm</button>';
        booruControlLeft.appendChild(resetSection);
        
        // Add click handler
        const newResetAlgorithmBtn = resetSection.querySelector('#reset-algorithm-btn');
        newResetAlgorithmBtn.addEventListener('click', async () => {
          try {
            newResetAlgorithmBtn.disabled = true;
            newResetAlgorithmBtn.textContent = 'Resetting...';
            
            const response = await fetch('http://localhost:3001/api/reset-algorithm', { method: 'POST' });
            const result = await response.json();
            
            if (response.ok) {
              showToast('Homepage algorithm reset successfully.', 'success');
              await loadHomepagePosts(true);
            } else {
              showToast(`Error resetting algorithm: ${result.error}`, 'error');
              console.error(`Error resetting algorithm: ${result.error}`);
            }
          } catch (error) {
            console.error(`Failed to reset algorithm: ${error.message}`);
            showToast(`Failed to reset algorithm: ${error.message}`, 'error');
          } finally {
            newResetAlgorithmBtn.disabled = false;
            newResetAlgorithmBtn.textContent = 'Reset Algorithm';
            showToast('Homepage algorithm reset completed.', 'success');
          }
        });
      } else if (resetAlgorithmBtn) {
        // Show existing button
        resetAlgorithmBtn.style.display = '';
      }

      // Show only counter in booru-control-right (direct children only)
      if (booruControlRight) {
        booruControlRight.querySelectorAll(':scope > *').forEach(el => {
          if (el.id === 'booru-total-count') {
            el.style.display = 'block';
          } else {
            el.style.display = 'none';
          }
        });
      }
      break;

    case 'scroller':
      // Scroller: primary buttons only (reload + ai-filter)
      if (primarySection) {
        primarySection.style.display = '';
        const reloadBtn = document.getElementById('reload-booru-btn');
        primarySection.querySelectorAll('button').forEach(btn => {
          btn.style.display = 'none';
        });
        if (reloadBtn) reloadBtn.style.display = '';
        if (aiFilterBtn) aiFilterBtn.style.display = '';
      }

      // Hide all right controls (direct children only)
      if (booruControlRight) {
        booruControlRight.querySelectorAll(':scope > *').forEach(el => {
          el.style.display = 'none';
        });
      }
      break;

    default:
      console.warn(`Unknown control bar view mode: ${viewMode}`);
  }
}

// Expose globally for tab switching and other modules
window.updateControlBar = updateControlBar;

// Function to show downloads gallery
async function showDownloadsGallery(forceReload = false) {

  if (window.isViewingDownloadsGallery && !forceReload) return; // Already on downloads

  const appContent = document.getElementById('app-content');
  const booruGallery = document.getElementById('booru-gallery');
  
  // Clear homepage mode
  window.isViewingHomepage = false;
  window.hasMoreResults = false; // Disable pagination loading when leaving homepage
  const showHomepageBtn = document.getElementById('show-homepage-btn');
  if (showHomepageBtn) showHomepageBtn.classList.remove('active');
  
  cleanupDownloadsGallery();
  booruGallery.innerHTML = '<i class="fas fa-circle-notch fa-spin image-loader" style="position: relative; color: var(--accent); font-size: 60px; width: 100%; height: 200px; line-height: 200px; text-align: center;"></i>';
  document.getElementById('load-more-icon')?.remove();
  const booruCounter = document.getElementById('booru-total-count');
  booruCounter.innerHTML = ''; // Clear total count
  
  // Abort any ongoing Booru loading
  if (currentAbortController) {
    currentAbortController.abort();
  }

  const artistSeperators = galleryWrapper.querySelectorAll('.artist-separator');
  artistSeperators.forEach(sep => sep.remove());
  
  // Hide scroller if it's visible
  const scrollerContent = document.getElementById('scroller-content');
  if (scrollerContent) {
    scrollerContent.style.display = 'none';
  }
  
  // Show booru content
  const booruContent = document.getElementById('booru-content');
  if (booruContent) {
    booruContent.style.display = 'block';
  }
  
  window.isViewingDownloadsGallery = true;
  window.isViewingScroller = false;
  activeTabId = null; // Clear active tab
  const showDownloadsBtn = document.getElementById('show-downloads-gallery-btn');
  const showScrollerBtn = document.getElementById('show-scroller-btn');
  // 1. Set downloads button active, remove active from scroller and all booru tabs
  if (showDownloadsBtn) showDownloadsBtn.classList.add('active');
  if (showScrollerBtn) showScrollerBtn.classList.remove('active');
  document.querySelectorAll('.booru-tab-item.active').forEach(tab => tab.classList.remove('active'));
  // 2. Set search input to downloads search text
  const searchInput = document.getElementById('search-filter-input');
  // Save current search to active tab before switching
  if (activeTabId && typeof saveCurrentTabState === 'function' && searchInput) {
    const currentTab = booruTabs.find(t => t.id === activeTabId);
    if (currentTab) {
      currentTab.state = currentTab.state || {};
      currentTab.state.searchTags = searchInput.value;
      saveCurrentTabState();
    }
  }

  // Restore downloads image size if available
  const imageSizeSlider = document.getElementById('image-size-slider');
  if (imageSizeSlider && window.sessionDownloadsImageSize !== undefined) {
    imageSizeSlider.value = window.sessionDownloadsImageSize;
    imageSizeSlider.dispatchEvent(new Event('input', { bubbles: true }));
  }

  if (searchInput) {
    searchInput.value = window.downloadsSearchText || '';
    // Dispatch event to trigger search if value was set
    if (window.downloadsSearchText) {
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  // Set up control bar for downloads mode
  updateControlBar('downloads');
  
  // Setup downloads-specific event listeners and elements
  const controlBar = document.querySelector('header.control-bar.booru-control-bar');
  if (controlBar) {
    const leftControls = controlBar.querySelector('.booru-control-left');
    const searchSection = controlBar.querySelector('.control-section-search');
    let downloadsMediaTypeSection = controlBar.querySelector('.control-section-downloads-media-type');
    if (downloadsMediaTypeSection && leftControls) {
      
      // Load saved media type filter state
      const savedState = getMediaTypeFilterState();
      
      // Add event listeners to media type buttons
      downloadsMediaTypeSection.querySelectorAll('.media-type-btn').forEach(btn => {
        const mediaType = btn.dataset.mediaType;
        // Apply saved state
        if (!savedState[mediaType]) {
          btn.classList.add('disabled');
        }
        btn.addEventListener('click', () => {
          btn.classList.toggle('disabled');
          // Save state
          const newState = getMediaTypeFilterState();
          newState[mediaType] = !newState[mediaType];
          setMediaTypeFilterState(newState);
          document.getElementById('search-filter-input')?.dispatchEvent(new Event('input', { bubbles: true }));
        });
      });
    }
    const downloadsDateSortSelect = document.getElementById('downloads-date-sort-select');
    if (downloadsDateSortSelect) {
      downloadsDateSortSelect.value = getDownloadsDateSortOrder();
      downloadsDateSortSelect.addEventListener('change', () => {
        setDownloadsDateSortOrder(downloadsDateSortSelect.value);
        if (window.downloadsGalleryOriginalPosts) {
          sortDownloadedPosts(window.downloadsGalleryOriginalPosts);
        }
        document.getElementById('search-filter-input')?.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }

    // Add rating filter listener for star buttons
    const ratingFilterStars = controlBar.querySelectorAll('.rating-filter-star');
    if (ratingFilterStars.length > 0) {
      // Set initial active state
      const currentFilter = window.downloadsRatingFilter || 'all';
      ratingFilterStars.forEach(btn => {
        if (btn.dataset.rating === currentFilter) {
          btn.classList.add('active');
        } else {
          btn.classList.remove('active');
        }
      });
      
      // Add click listeners
      ratingFilterStars.forEach(btn => {
        btn.addEventListener('click', () => {
          const rating = btn.dataset.rating;
          window.downloadsRatingFilter = rating;
          
          // Update active state - activate all stars up to and including the clicked one
          ratingFilterStars.forEach(b => {
            if (b.dataset.rating === 'all') {
              b.classList.remove('active');
            } else if (rating === 'all') {
              b.classList.remove('active');
            } else {
              const btnRating = parseInt(b.dataset.rating);
              const clickedRating = parseInt(rating);
              if (btnRating <= clickedRating) {
                b.classList.add('active');
              } else {
                b.classList.remove('active');
              }
            }
          });
          
          // Trigger search filter update
          document.getElementById('search-filter-input')?.dispatchEvent(new Event('input', { bubbles: true }));
        });
      });
    }
    
    // Add shuffle button before search input if not already added (original logic)
    // Always remove sort by artist button before adding (prevents it from appearing in regular galleries)
    const existingSortArtistBtn = document.getElementById('downloads-sort-artist-btn');
    if (existingSortArtistBtn) existingSortArtistBtn.remove();
    if (searchSection && !document.getElementById('downloads-shuffle-btn')) {
      // Shuffle Button (existing logic)
      const shuffleBtn = document.createElement('button');
      shuffleBtn.id = 'downloads-shuffle-btn';
      shuffleBtn.className = 'btn-icon';
      shuffleBtn.title = 'Shuffle downloads';
      shuffleBtn.innerHTML = '<i class="fas fa-random"></i>';
      shuffleBtn.addEventListener('click', () => {
        // Shuffle the current posts array
        if (window.allDownloadedPosts && window.allDownloadedPosts.length > 0) {
          // Fisher-Yates shuffle algorithm
          const shuffled = [...window.allDownloadedPosts];
          for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
          }
          window.allDownloadedPosts = shuffled;
          window.downloadsPaginationIndex = 0;
          const limit = parseInt(document.getElementById('booru-limit-input')?.value) || 100;
          const initialPosts = shuffled.slice(0, limit);
          window.booruPosts = initialPosts;
          window.downloadsPaginationIndex = limit;
          window.hasMoreResults = limit < shuffled.length;
          if (booruGallery) {
            if (typeof $.fn.justifiedGallery !== 'undefined') {
              $(booruGallery).find('img').off('load error');
              $(booruGallery).justifiedGallery('destroy');
            }
            const galleryWrapper = document.getElementById('gallery-wrapper');
            galleryWrapper.querySelectorAll('.booru-gallery:not([id])').forEach(gallery => gallery.remove());
            const artistSeperators = galleryWrapper.querySelectorAll('.artist-separator');
            artistSeperators.forEach(separator => separator.remove());
            const booruGalleryTemp = document.getElementById('booru-gallery');
            booruGalleryTemp.innerHTML = '';
          }
          const seperateByArtist = document.getElementById('downloads-sort-artist-btn')?.classList.contains('btn-accent');
          renderBooruGallery(initialPosts, false, seperateByArtist);
          showToast('Downloads shuffled', 'success');
        }
      });
      const primarySection = controlBar.querySelector('.control-section-primary');
      primarySection.appendChild(shuffleBtn);
    }
    // Add sort by artist button ONLY in downloads gallery
    if (window.isViewingDownloadsGallery && searchSection && !document.getElementById('downloads-sort-artist-btn')) {
      const sortArtistBtn = document.createElement('button');
      sortArtistBtn.id = 'downloads-sort-artist-btn';
      sortArtistBtn.className = 'btn-icon';
      sortArtistBtn.title = 'Sort by Artist';
      sortArtistBtn.innerHTML = '<i class="fa-solid fa-bars"></i>';
      // Restore toggle state from session/localStorage
      let sortByArtist = false;
      if (window.sessionSortByArtist !== undefined) {
        sortByArtist = window.sessionSortByArtist;
      } else {
        const saved = localStorage.getItem('downloadsSortByArtist');
        sortByArtist = saved === 'true';
        window.sessionSortByArtist = sortByArtist;
      }
      if (sortByArtist) sortArtistBtn.classList.add('btn-accent');
      sortArtistBtn.addEventListener('click', () => {
        sortByArtist = !sortByArtist;
        window.sessionSortByArtist = sortByArtist;
        localStorage.setItem('downloadsSortByArtist', sortByArtist);
        if (sortByArtist) {
          sortArtistBtn.classList.add('btn-accent');
        } else {
          sortArtistBtn.classList.remove('btn-accent');
        }
        if (sortByArtist) {
          document.getElementById('search-filter-input')?.dispatchEvent(new Event('input', { bubbles: true }));
          document.getElementById('search-filter-input')?.dispatchEvent(new Event('blur', { bubbles: true }));
        } else {
          document.getElementById('reload-booru-btn')?.dispatchEvent(new Event('click', { bubbles: true }));
          document.getElementById('reload-booru-btn')?.dispatchEvent(new Event('blur', { bubbles: true }));
        }
        if (typeof saveSession === 'function') saveSession();
      });
      const primarySection = controlBar.querySelector('.control-section-primary');
      primarySection.appendChild(sortArtistBtn);
    }
    // Remove sort by artist button if it exists when not in downloads gallery
    if (!window.isViewingDownloadsGallery) {
      const sortArtistBtn = document.getElementById('downloads-sort-artist-btn');
      if (sortArtistBtn) sortArtistBtn.remove();
    }
  }

  let downloadedPosts = await dbStore.getAllDownloadedPosts();

  // 4. Render downloads gallery
  if (typeof dbStore !== 'undefined' && dbStore) {
    // Filter out posts where files don't exist on the server
    const filenames = downloadedPosts.map(p => getFilenameFromUrl(p.imageUrl, p.id));
    try {
      const response = await fetch('http://localhost:3001/check-downloaded-images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filenames })
      });
      
      if (response.ok) {
        const data = await response.json();
        const existingFiles = new Set(Object.keys(data.downloaded).filter(f => data.downloaded[f]));
        const beforeCount = downloadedPosts.length;
        const removedPosts = downloadedPosts.filter(p => {
          const filename = getFilenameFromUrl(p.imageUrl, p.id);
          return !existingFiles.has(filename);
        });
        downloadedPosts = downloadedPosts.filter(p => {
          const filename = getFilenameFromUrl(p.imageUrl, p.id);
          return existingFiles.has(filename);
        });
        if (removedPosts.length > 0) {
          const count = removedPosts.length;
          console.log(`Cannot find ${count} posts with missing files`);
          
          showConfirmToast(
            `Cannot find ${count} posts with missing files. Remove from database?`,
            () => {
              // Yes - Remove posts from database
              removedPosts.forEach(p => {
                if (dbStore) {
                  dbStore.removeDownloadedPost(p.id).catch(err => {
                    console.error(`Failed to remove post ${p.id} from database:`, err);
                  });
                } else {
                  console.warn('dbStore not available, cannot remove post:', p.id);
                }
              });
              showToast(`Removed ${count} posts with missing files`, 'success');
              window.updateAppLoadingDownloadCount(-count);
            },
            () => {
              // No - Do nothing
              console.log('User chose not to remove posts with missing files');
            }
          );
        }
      }
    } catch (err) {
      console.warn('Could not verify file existence, showing all posts:', err);
    }
    
    // Ensure author is set to artist for downloaded posts
    downloadedPosts.forEach(p => {
      if (p.artist && p.artist !== 'Unknown') {
        p.author = p.artist;
      }
      // Mark scraper posts so downloads always refetch full details
      if (p.source) {
        const sourceConfig = booruSourcesManager.getSource(p.source);
        if (sourceConfig && sourceConfig.type === 'scraper') {
          p._isScraperPost = true;
        }
      }
      // Convert remote URLs to local URLs for downloaded files
      // Store original URLs for reference but use local serving for display
      if (p.imageUrl) {
        p.originalImageUrl = p.imageUrl;
        const filename = getFilenameFromUrl(p.imageUrl, p.id);
        // Preserve file type detection by keeping extension in imageUrl
        p.imageUrl = `http://localhost:3001/serve-local-file/${encodeURIComponent(filename)}`;
        p.thumbnailUrl = p.imageUrl; // Use same local file for thumbnail (already full quality)
      }
    });
    const uniqueArtists = [...new Set(downloadedPosts.map(p => p.artist || p.author || 'Unknown'))];
    // Sort by download date, newest first
    if (Array.isArray(downloadedPosts)) {
      if (downloadedPosts.length > 0 && downloadedPosts.some(p => p.downloadedAt)) {
        sortDownloadedPosts(downloadedPosts);
      } else {
        downloadedPosts.reverse();
      }
    }

    if (booruGallery) {
      booruGallery.innerHTML = '';
      document.getElementById('load-more-icon')?.remove();
      booruGallery.classList.add('downloads-gallery');
    }
    // Set window properties for lightbox navigation and pagination
    window.downloadsGalleryOriginalPosts = downloadedPosts;
    window.allDownloadedPosts = downloadedPosts; // Store current result set
    window.booruPosts = []; // Will be filled incrementally
    window.downloadsPaginationIndex = 0; // Track current pagination position
    window.hasMoreResults = true;
    window.totalResultCount = downloadedPosts.length;
    
    // Load initial batch based on limit input
    const limit = parseInt(document.getElementById('booru-limit-input')?.value) || 100;
    const initialPosts = downloadedPosts.slice(0, limit);
    
    // For scraper posts without aspect ratio, preload from thumbnails to extract correct aspect ratio
    const scraperPostsToPreload = initialPosts.filter(p => p._isScraperPost && !p.aspectRatio);
    if (scraperPostsToPreload.length > 0) {
      // Group scraper posts by source and preload each group
      const postsBySource = {};
      scraperPostsToPreload.forEach(p => {
        if (!postsBySource[p.source]) postsBySource[p.source] = [];
        postsBySource[p.source].push(p);
      });
      // Preload for each source
      for (const [sourceId, posts] of Object.entries(postsBySource)) {
        await preloadScraperThumbnailsForAspectRatio(posts, sourceId);
      }
    }
    
    window.booruPosts = initialPosts;
    window.downloadsPaginationIndex = limit;
    window.hasMoreResults = limit < downloadedPosts.length;

    // Set booruTotalCount to downloads count
    if (booruTotalCount) {
      booruTotalCount.innerHTML = `DOWNLOADS <b>${downloadedPosts.length}</b>`;
      booruTotalCount.style.display = 'block';
    }
    // 5. Enable search filter for downloads gallery
    if (searchInput) {
      const downloadsSearchHandler = function() {
        window.downloadsSearchText = searchInput.value;
        window.debouncedSave();
        const val = searchInput.value.trim().toLowerCase();
        const selectedSource = document.getElementById('downloads-source-select')?.value;
        const sourcePosts = window.downloadsGalleryOriginalPosts || downloadedPosts;
        
        // Get enabled media types from saved state
        const mediaTypeState = getMediaTypeFilterState();
        const enabledMediaTypes = new Set();
        if (mediaTypeState.image) enabledMediaTypes.add('image');
        if (mediaTypeState.gif) enabledMediaTypes.add('gif');
        if (mediaTypeState.video) enabledMediaTypes.add('video');
        
        // Get rating filter
        const ratingFilter = window.downloadsRatingFilter || 'all';
        
        // Check if search contains OR operator ||
        const hasOrOperator = val.includes('||');
        let filterGroups = [];
        
        if (hasOrOperator) {
          // Split by || to create OR groups
          filterGroups = val.split('||').map(group => group.trim()).filter(g => g.length > 0);
        } else {
          // No OR operator, treat entire search as single AND group
          filterGroups = val.length > 0 ? [val] : [];
        }
        
        const filtered = sourcePosts.filter(post => {
          if (selectedSource && post.source !== selectedSource) {
            return false;
          }
          
          // Apply rating filter
          if (ratingFilter !== 'all') {
            const minRating = parseInt(ratingFilter);
            const postRating = post.rating || 0;
            if (postRating < minRating) {
              return false;
            }
          }
          
          // Check media type filter
          if (enabledMediaTypes.size > 0) {
            const postMediaType = getPostMediaType(post);
            if (!enabledMediaTypes.has(postMediaType)) {
              return false;
            }
          }
          
          // If no filter groups, include all posts
          if (!filterGroups.length) {
            return true;
          }
          
          const tags = post.tags || [];
          const artist = Array.isArray(post.artist)
            ? post.artist.join(' ').toLowerCase()
            : (post.artist || '').toLowerCase();
          
          // Check if post matches any of the OR groups (OR logic between groups)
          return filterGroups.some(group => {
            const tokens = group.split(/\s+/);
            // Within each group, all tokens must match (AND logic)
            return tokens.every(token => {
              const isExcluded = token.startsWith('!') || token.startsWith('-');
              const bareToken = isExcluded ? token.slice(1) : token;
              if (!bareToken) return true;
              const matches = tags.some(tag => tag.toLowerCase().startsWith(bareToken)) || artist.startsWith(bareToken);
              return isExcluded ? !matches : matches;
            });
          });
        });
        // Reset pagination for filtered results
        window.allDownloadedPosts = filtered;
        window.downloadsPaginationIndex = 0;
        const limit = parseInt(document.getElementById('booru-limit-input')?.value) || 100;
        const initialPosts = filtered.slice(0, limit);
        window.booruPosts = initialPosts;
        window.downloadsPaginationIndex = limit;
        window.hasMoreResults = limit < filtered.length;

        const galleryWrapper = document.getElementById('gallery-wrapper');
        galleryWrapper.querySelectorAll('.booru-gallery:not([id])').forEach(gallery => gallery.remove());
        const artistSeperators = galleryWrapper.querySelectorAll('.artist-separator');
        artistSeperators.forEach(separator => separator.remove());
        const booruGalleryTemp = document.getElementById('booru-gallery');
        booruGalleryTemp.innerHTML = '';
        
        const seperateByArtist = document.getElementById('downloads-sort-artist-btn')?.classList.contains('btn-accent');
        renderBooruGallery(initialPosts, false, seperateByArtist);
        // Update booruTotalCount to filtered count
        if (booruTotalCount) {
          booruTotalCount.innerHTML = `DOWNLOADS <b>${filtered.length}</b>`;
        }
      };
      searchInput.addEventListener('input', () => {
        if (window.isViewingDownloadsGallery) {
          if (searchHandlerTimeout) {
            clearTimeout(searchHandlerTimeout);
          }
          searchHandlerTimeout = setTimeout(() => {
            downloadsSearchHandler();
            const exportSlider = document.getElementById('export-wiggle-room-slider');
            if (exportSlider) {
              exportSlider.dispatchEvent(new Event('input', { bubbles: true }));
            }
          }, 400);
        }
      });
      // Store the handler for removal later
      searchInput._downloadsSearchHandler = downloadsSearchHandler;
    }

    updateSourceFilter();
    updateArtistFilter();
    
    const endMessage = document.querySelector('.booru-end-message');
    if (endMessage) endMessage.style.display = 'none';

    setTimeout(() => {
      if (booruGallery && document.getElementById('show-downloads-gallery-btn').classList.contains('active')) {
        booruGallery.classList.add('downloads-gallery');
      }
    }, 2000);
    document.getElementById('search-filter-input')?.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('search-filter-input')?.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  if (appContent) {
    const existingSidebar = document.getElementById('downloads-sidebar');
    if (existingSidebar) {
      existingSidebar.remove();
    }
    const downloadsSidebar = document.createElement('div');
    downloadsSidebar.id = 'downloads-sidebar';
    downloadsSidebar.className = 'downloads-sidebar';
    appContent.appendChild(downloadsSidebar);
    renderDownloadsSidebar();
  }

  // Save the state
  if (window.debouncedSave) window.debouncedSave();
}

// Make it global
window.showDownloadsGallery = showDownloadsGallery;
window.showHomepage = showHomepage;

// Function to load homepage posts
async function loadHomepagePosts(fetchNew = false, append = false) {
  if (homepageIsFetching) {
    console.warn('Homepage fetch already in progress, skipping new request.');
    return;
  }
  homepageIsFetching = true;
  const booruGallery = document.getElementById('booru-gallery');
  const booruCounter = document.getElementById('booru-total-count');
  const noPostsAvailable = document.getElementById('no-posts-available');

  if (noPostsAvailable) {
    noPostsAvailable.remove();
  }
  
  // Ensure counter is visible on homepage
  if (booruCounter) {
    booruCounter.style.display = 'block';
  }
  
  try {
    // APPEND MODE: Fetch new batch and append to existing gallery
    if (append && fetchNew) {
      const batchResponse = await fetch('http://localhost:3001/api/get-favorite-batch');
      const batchData = await batchResponse.json();
      
      if (!batchResponse.ok) {
        const errMsg = batchData.error || 'Unknown error';
        showToast(`Error fetching posts: ${errMsg}`, 'error');
        if (booruGallery) {
          booruGallery.innerHTML = '';
        }
        homepageIsFetching = false;
        return;
      }

      const response = await fetch('http://localhost:3001/api/db/settings/homepage-data');
      let newPosts = await response.json();
      
      // Validate posts
      for (const post of newPosts) {
        if (typeof post.tags === 'string') {
          post.tags = post.tags.split(/\s+/).filter(t => t.length > 0);
        } else if (!Array.isArray(post.tags)) {
          post.tags = [];
        }
        if (!post.imageUrl) {
          post.imageUrl = post.file_url || post.sample_url || post.preview_url;
        }
      }
      
      // Check if no posts are available
      if (newPosts.length === 0) {
        showToast('No posts available', 'info');
        if (booruGallery) {
          if (!booruGallery.innerHTML || booruGallery.innerHTML.trim() === '') {
            booruGallery.innerHTML = `<div id='no-posts-available'><div>No posts available</div></div>`;
          }
        }
        const booruLoading = document.getElementById('booru-loading');
        if (booruLoading) booruLoading.style.display = 'none';
        homepageIsFetching = false;
        return;
      }
      
      // Append to existing booruPosts array
      window.booruPosts = window.booruPosts.concat(newPosts);
      window.totalResultCount = window.booruPosts.length;
      
      // Set activeTabId to "homepage" so createBooruImageElement uses the homepage cache
      const previousTabId = typeof activeTabId !== 'undefined' ? activeTabId : null;
      activeTabId = 'homepage';
      
      // Render appended posts without clearing gallery
      renderBooruGallery(newPosts, true, false);
      
      // Restore previous activeTabId
      activeTabId = previousTabId;
      
      // Update counter
      if (booruCounter) {
        booruCounter.innerHTML = `HOMEPAGE <b>${window.booruPosts.length}</b>`;
      }
      
      homepageIsFetching = false;
      return;
    }
    
    // FRESH LOAD MODE: Load all posts from homepage table
    if (booruGallery) {
      if (typeof $.fn.justifiedGallery !== 'undefined') {
        $(booruGallery).find('img').off('load error');
        $(booruGallery).justifiedGallery('destroy');
      }
      booruGallery.innerHTML = '<i class="fas fa-circle-notch fa-spin image-loader" style="position: relative; color: var(--accent); font-size: 60px; width: 100%; height: 200px; line-height: 200px; text-align: center;"></i>';
    }
    
    // Fetch new posts from all artists and populate homepage table if requested
    if (fetchNew) {
      const batchResponse = await fetch('http://localhost:3001/api/get-favorite-batch');
      const batchData = await batchResponse.json();
      
      if (!batchResponse.ok) {
        const errMsg = batchData.error || 'Unknown error';
        showToast(`Error fetching posts: ${errMsg}`, 'error');
        if (booruGallery) {
          booruGallery.innerHTML = '';
        }
        homepageIsFetching = false;
        return;
      }
    }
    
    // Load all posts from the homepage table in the database
    const response = await fetch('http://localhost:3001/api/db/settings/homepage-data');
    const allPosts = await response.json();
    
    if (!response.ok) {
      const errMsg = (typeof allPosts === 'object' && allPosts.error) ? allPosts.error : 'Unknown error';
      showToast(`Error loading posts: ${errMsg}`, 'error');
      if (booruGallery) {
        booruGallery.innerHTML = `<div style="display: flex; align-items: center; justify-content: center; width: 100%; height: 300px; flex-direction: column; color: var(--text-secondary); font-size: 18px; text-align: center;"><i class="fas fa-exclamation-circle" style="font-size: 48px; margin-bottom: 10px;"></i><div>Error loading posts</div><div style="font-size: 14px; margin-top: 5px;">${errMsg}</div></div>`;
      }
      homepageIsFetching = false;
      return;
    }
    
    // Handle both array and wrapped response
    let posts = Array.isArray(allPosts) ? allPosts : [];
    
    // Validate posts
    for (const post of posts) {
      if (typeof post.tags === 'string') {
        post.tags = post.tags.split(/\s+/).filter(t => t.length > 0);
      } else if (!Array.isArray(post.tags)) {
        post.tags = [];
      }
      if (!post.imageUrl) {
        post.imageUrl = post.file_url || post.sample_url || post.preview_url;
      }
    }
    
    // Check if no posts are available
    if (posts.length === 0) {
      if (booruGallery) {
        booruGallery.innerHTML = `<div id='no-posts-available'><div>No posts available</div></div>`;
      }
      window.booruPosts = [];
      window.totalResultCount = 0;
      window.hasMoreResults = false;
      if (booruCounter) {
        booruCounter.innerHTML = `HOMEPAGE <b>0</b>`;
        booruCounter.style.display = 'block';
      }
      homepageIsFetching = false;
      return;
    }
    
    // Clear gallery
    if (booruGallery) {
      booruGallery.innerHTML = '<i class="fas fa-circle-notch fa-spin image-loader" style="position: relative; color: var(--accent); font-size: 60px; width: 100%; height: 200px; line-height: 200px; text-align: center;"></i>';
    }
    
    // Set window state - no pagination needed
    window.booruPosts = posts;
    window.totalResultCount = posts.length;
    window.hasMoreResults = false;
    
    // Restore homepage cache for thumbnail reuse
    const HOMEPAGE_CACHE_ID = 'homepage';
    await restoreThumbnailCacheForTab(HOMEPAGE_CACHE_ID);
    
    // Set activeTabId to "homepage" so createBooruImageElement uses the homepage cache
    const previousTabId = typeof activeTabId !== 'undefined' ? activeTabId : null;
    activeTabId = HOMEPAGE_CACHE_ID;
    
    // Render all posts
    renderBooruGallery(posts, false, false);
    
    // Restore previous activeTabId after render completes
    activeTabId = previousTabId;
    
    // Update counter to show total posts in homepage table
    if (booruCounter) {
      booruCounter.innerHTML = `HOMEPAGE <b>${posts.length}</b>`;
      booruCounter.style.display = 'block';
    }
    
  } catch (error) {
    showToast(`Error loading posts: ${error.message}`, 'error');
    const booruGallery = document.getElementById('booru-gallery');
    if (booruGallery && !append) {
      if (booruGallery) {
        booruGallery.innerHTML = `<div id='no-posts-available'><div>No posts available</div></div>`;
      }
      window.booruPosts = [];
      window.totalResultCount = 0;
      window.hasMoreResults = false;
      if (booruCounter) {
        booruCounter.innerHTML = `HOMEPAGE <b>0</b>`;
        booruCounter.style.display = 'block';
      }
    }
  }
  homepageIsFetching = false;
}

// Clean up posts up to and including the downloaded post from homepage table
async function cleanupHomepageOlderPosts(downloadedPost) {
  try {
    const response = await fetch('http://localhost:3001/api/db/homepage/cleanup-until-post', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(downloadedPost)
    });
    
    const result = await response.json();
    
    if (!response.ok) {
      console.warn('[cleanupHomepageOlderPosts] Error:', result.error || 'Unknown error');
      return;
    }
  } catch (error) {
    console.error('[cleanupHomepageOlderPosts] Error:', error);
  }
}

function cleanupDownloadsGallery() {
  const galleryWrapper = document.getElementById('gallery-wrapper');
  if (!galleryWrapper) return;

  galleryWrapper.querySelectorAll('.booru-gallery:not(#booru-gallery)').forEach(gallery => {
    if (typeof cleanupGallery !== 'undefined') {
      cleanupGallery(gallery);
    }
    gallery.remove();
  });
  galleryWrapper.querySelectorAll('.artist-separator').forEach(sep => sep.remove());

  const booruGallery = document.getElementById('booru-gallery');
  if (!booruGallery) return;

  if (typeof $ !== 'undefined' && typeof $.fn.justifiedGallery !== 'undefined') {
    try {
      $(booruGallery).find('img').off('load error');
      $(booruGallery).justifiedGallery('destroy');
    } catch (e) {
      console.warn('Failed to destroy justifiedGallery during downloads cleanup:', e);
    }
  }

  if (typeof cleanupGallery !== 'undefined') {
    cleanupGallery(booruGallery);
  } else {
    booruGallery.innerHTML = '';
    document.getElementById('load-more-icon')?.remove();
  }
  booruGallery.style.height = '300px';
}

if (!window._booruPreviewFreezeMousedownListenerInstalled) {
  window._booruPreviewFreezeMousedownListenerInstalled = true;
  document.addEventListener('mousedown', (e) => {
    if (e.button === 1) {
      const previewMedia = document.querySelector('.booru-hover-preview-media img, .booru-hover-preview-media video');
      if (previewFrozen && previewMedia && e.target === previewMedia && typeof window.resetPreviewFrozen === 'function') {
        window.resetPreviewFrozen();
      }
    }
  });
}

// Helper function to get gallery margins from CSS gap value
function getGalleryMargins() {
  try {
    const gallery = document.getElementById('booru-gallery') || document.querySelector('.booru-gallery');
    if (gallery) {
      const gapValue = window.getComputedStyle(gallery).gap;
      // Extract numeric value from gap (e.g., "10px" -> 10)
      const numericValue = parseInt(gapValue, 10);
      if (!isNaN(numericValue)) {
        return numericValue;
      }
    }
  } catch (e) {
    console.warn('Failed to get gallery margins from CSS:', e);
  }
  return 10; // Fallback to default if element not found or parsing fails
}

// Initialize booru browser
function initBooruBrowser() {
  // Tag suggestions are queried on demand to avoid loading the full table on launch.
  window.isViewingDownloadsGallery = false;
  window.isViewingHomepage = false;
  window.hasMoreResults = false; // Disabled by default until a view is activated
  // Add handler for show-downloads-gallery-btn
  const showDownloadsBtn = document.getElementById('show-downloads-gallery-btn');
  if (showDownloadsBtn) {
    showDownloadsBtn.addEventListener('click', async () => {
      await showDownloadsGallery();
    });
  }
  // Add handler for show-scroller-btn
  const showScrollerBtn = document.getElementById('show-scroller-btn');
  if (showScrollerBtn) {
    showScrollerBtn.addEventListener('click', () => {
      showScrollerBtn.classList.add('active');
      if (showDownloadsBtn) showDownloadsBtn.classList.remove('active');
      const showHomepageBtn = document.getElementById('show-homepage-btn');
      if (showHomepageBtn) showHomepageBtn.classList.remove('active');
      document.querySelectorAll('.booru-tab-item.active').forEach(tab => tab.classList.remove('active'));
      window.isViewingDownloadsGallery = false;
      window.isViewingHomepage = false;
      window.isViewingScroller = true;
      window.hasMoreResults = false; // Disable pagination for scroller view
      activeTabId = null;
      
      // Reset downloads pagination state
      window.allDownloadedPosts = null;
      window.downloadsPaginationIndex = 0;
      
      // Remove shuffle button if it exists
      const shuffleBtn = document.getElementById('downloads-shuffle-btn');
      if (shuffleBtn) shuffleBtn.remove();
      const sortArtistBtn = document.getElementById('downloads-sort-artist-btn');
      if (sortArtistBtn) sortArtistBtn.remove();
      const downloadsDateSortSection = document.querySelector('.control-section-downloads-date-order');
      if (downloadsDateSortSection) downloadsDateSortSection.remove();
      const downloadsMediaTypeSection = document.querySelector('.control-section-downloads-media-type');
      if (downloadsMediaTypeSection) downloadsMediaTypeSection.remove();
      
      const booruContent = document.getElementById('booru-content');
      if (booruContent) {
        booruContent.style.display = 'none';
      }

      const existingSidebar = document.getElementById('downloads-sidebar');
      if (existingSidebar)
        existingSidebar.remove();

      const contentParent = booruContent.parentElement;
      
      // Set up control bar for scroller mode
      updateControlBar('scroller');

      // Check if scroller already exists, if so just show it
      let scrollerContent = document.getElementById('scroller-content');
      if (scrollerContent) {
        scrollerContent.style.display = 'block';
        // Save state
        if (window.debouncedSave) window.debouncedSave();
        return; // Exit early, scroller already initialized
      }

      // Fill scroller with content (only if doesn't exist)
      if (contentParent) {

        scrollerContent = document.createElement('div');
        scrollerContent.id = 'scroller-content';
        scrollerContent.style.cssText = 'z-index: 800; position: absolute; top: 0; left: 0; width: 100%; height: 100%;';
        scrollerContent.className = 'shorts-scroller';

        // Create main container
        const mainContainer = document.createElement('div');
        mainContainer.className = 'shorts-main-container';

        // Create left container (flex grow)
        const leftContainer = document.createElement('div');
        leftContainer.className = 'shorts-side-container shorts-left-container';

        // Create middle container
        const middleContainer = document.createElement('div');
        middleContainer.className = 'shorts-middle-container';

        // Create phone viewport
        const phoneViewport = document.createElement('div');
        phoneViewport.className = 'shorts-phone-viewport';
        phoneViewport.id = 'shorts-phone-viewport';

        // Create posts container (will hold multiple posts)
        const postsContainer = document.createElement('div');
        postsContainer.className = 'shorts-posts-container';
        postsContainer.id = 'shorts-posts-container';

        phoneViewport.appendChild(postsContainer);
        middleContainer.appendChild(phoneViewport);

        // Create right container (flex grow)
        const rightContainer = document.createElement('div');
        rightContainer.className = 'shorts-side-container shorts-right-container';

        // Create sidebar with tags
        const tagsSidebar = document.createElement('div');
        tagsSidebar.className = 'shorts-tags-sidebar';
        tagsSidebar.id = 'shorts-tags-sidebar';

        const tagsContent = document.createElement('div');
        tagsContent.className = 'shorts-tags-content';
        tagsContent.id = 'shorts-tags-content';

        const tagsFooter = document.createElement('div');
        tagsFooter.className = 'booru-hover-preview-footer';
        tagsFooter.id = 'shorts-tags-footer';
        tagsFooter.innerHTML = '<div class="booru-hover-preview-author" id="shorts-author-container"></div>';

        tagsSidebar.appendChild(tagsContent);
        tagsSidebar.appendChild(tagsFooter);

        rightContainer.appendChild(tagsSidebar);

        mainContainer.appendChild(leftContainer);
        mainContainer.appendChild(middleContainer);
        mainContainer.appendChild(rightContainer);

        // Create dark overlay for backgrounds
        const darkOverlay = document.createElement('div');
        darkOverlay.className = 'shorts-dark-overlay';
        scrollerContent.appendChild(darkOverlay);

        scrollerContent.appendChild(mainContainer);
        contentParent.appendChild(scrollerContent);

        // Initialize scroller functionality
        initializeScroller();
      }

      // Initialize scroller with scroll snap and API fetching
      function initializeScroller() {
        const scrollerContent = document.getElementById('scroller-content');
        const phoneViewport = document.getElementById('shorts-phone-viewport');
        const postsContainer = document.getElementById('shorts-posts-container');
        const tagsContent = document.getElementById('shorts-tags-content');
        const postIndexDisplay = document.getElementById('post-index');

        let currentPostIndex = 0;
        let posts = [];
        let isLoading = false;
        let scrollTimeout = null;
        let animationFrameId = null;
        let activeBackgroundLayer = 1; // Track which layer is currently visible (1 or 2)

        // Fetch posts from API
        async function fetchPosts(retries = 3) {
          if (isLoading) return;
          isLoading = true;

          try {
            const favoriteTags = []; // TODO: Fetch favorite tags from user settings or database
            const filterDownloaded = true;
            const filterAI = !document.getElementById('ai-filter-toggle')?.classList.contains('active');
            
            const url = `http://localhost:3001/api/recommended-posts?favoriteTags=${encodeURIComponent(favoriteTags.join(','))}&filterDownloaded=${filterDownloaded}&filterAI=${filterAI}`;
            
            const response = await fetch(url);
            
            if (!response.ok) {
              if (response.status === 500 && retries > 0) {
                // Retry on 500 error
                isLoading = false;
                await new Promise(resolve => setTimeout(resolve, 500));
                return fetchPosts(retries - 1);
              }
              throw new Error(`HTTP ${response.status}`);
            }
            
            const data = await response.json();
            
            if (!data.posts || data.posts.length === 0) {
              // Retry if empty
              if (retries > 0) {
                isLoading = false;
                await new Promise(resolve => setTimeout(resolve, 500));
                return fetchPosts(retries - 1);
              }
              throw new Error('No posts returned');
            }

            for (let i = 0; i < data.posts.length; i++) {
              const post = data.posts[i];
              const artists = post.artist?.filter(item => item.type === "artist")?.map(item => item.tag) ?? ['?'];
              data.posts[i].artist = artists; // Store artists in post object for later use
            }
            
            posts = [...posts, ...data.posts];
            renderPosts();
          } catch (error) {
            console.error('Error fetching posts:', error);
            showToast('Error fetching posts: ' + error.message, 'error');
          } finally {
            isLoading = false;
          }
        }

        // Render posts to container
        function renderPosts() {
          const newPosts = posts.slice(postsContainer.children.length);
          
          newPosts.forEach((post, index) => {
            const postDiv = document.createElement('div');
            postDiv.className = 'shorts-post';
            postDiv.dataset.postIndex = postsContainer.children.length + index;
            postDiv.dataset.postId = post.id;
            postDiv.dataset.postSource = 'rule34';

            const imageContainer = document.createElement('div');
            imageContainer.className = 'shorts-image-container';

            const img = document.createElement('img');
            img.src = getImageUrl(post.image_url || post.sample_url || post.high_quality_url);
            img.alt = `Post ${post.id}`;
            img.className = 'shorts-image';
            img.dataset.artists = post.artist.join(', ');

            // Load high quality image in background once preview is loaded
            const highQualityUrl = post.high_quality_url || post.sample_url;
            if (highQualityUrl && highQualityUrl !== (post.image_url || post.sample_url || post.high_quality_url)) {
              img.addEventListener('load', () => {
                // Add loading spinner overlay
                const loadingOverlay = document.createElement('div');
                loadingOverlay.className = 'preview-loading-overlay';
                loadingOverlay.innerHTML = `
                  <svg class="preview-progress-circle" viewBox="0 0 100 100" width="45" height="45">
                    <circle class="preview-progress-bg" cx="50" cy="50" r="42" />
                    <circle class="preview-progress-fill" cx="50" cy="50" r="42" />
                  </svg>
                  <div class="preview-loading-percent">0%</div>
                `;
                imageContainer.style.position = 'relative';
                imageContainer.appendChild(loadingOverlay);
                
                // Preload high quality image
                const highQualityImg = new Image();
                highQualityImg.onload = () => {
                  // Swap to high quality once loaded
                  img.src = getImageUrl(highQualityUrl);
                  img.dataset.highQualityLoaded = 'true';
                  // Remove loading overlay
                  loadingOverlay.remove();
                };
                highQualityImg.src = getImageUrl(highQualityUrl);
              }, { once: true });
            }

            imageContainer.appendChild(img);
            
            // Add download button
            const downloadBtn = document.createElement('button');
            downloadBtn.className = 'booru-download-btn';
            downloadBtn.innerHTML = '<i class="fas fa-download"></i>';
            downloadBtn.title = 'Download';
            
            // Add progress bar (hidden by default)
            const progressContainer = document.createElement('div');
            progressContainer.className = 'booru-download-progress';
            progressContainer.style.display = 'none';
            const progressBar = document.createElement('div');
            progressBar.className = 'booru-download-progress-bar';
            progressBar.style.width = '0%';
            progressContainer.appendChild(progressBar);
            
            // Store download state - set to true if viewing downloads gallery (these are already downloaded)
            const isFromDownloadsGallery = window.isViewingDownloadsGallery || post.downloadedAt;
            postDiv.dataset.downloaded = isFromDownloadsGallery ? 'true' : 'false';
            
            // Store hover handlers for removal later
            let hoverHandlers = null;
            
            // If from downloads gallery, set button to downloaded state immediately
            if (isFromDownloadsGallery) {
              downloadBtn.innerHTML = '<i class="fas fa-check"></i>';
              downloadBtn.classList.add('downloaded');
              downloadBtn.title = 'Delete';
              
              // Add hover handlers for downloaded state
              const mouseEnterHandler = () => {
                downloadBtn.innerHTML = '<i class="fas fa-times"></i>';
              };
              const mouseLeaveHandler = () => {
                downloadBtn.innerHTML = '<i class="fas fa-check"></i>';
              };
              hoverHandlers = { mouseEnterHandler, mouseLeaveHandler };
              downloadBtn.addEventListener('mouseenter', mouseEnterHandler);
              downloadBtn.addEventListener('mouseleave', mouseLeaveHandler);
            }
            
            // Normalize post structure for consistency
            if (!post.imageUrl) post.imageUrl = post.image_url || post.sample_url || post.high_quality_url || 'Unknown';
            if (!post.source) post.source = 'rule34';
            if (!post.author) post.author = '?';
            
            // Check if this image is already downloaded (skip if already from downloads gallery)
            if (window.downloadFolder && !isFromDownloadsGallery) {
              const filename = getFilenameFromUrl(post.imageUrl, post.id);
              const key = getImageKey(post.imageUrl);
              fetch('http://localhost:3001/check-downloaded-images', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ filenames: [filename], keys: [key] })
              })
              .then(res => res.json())
              .then(data => {
                const isDL = (data.downloaded && data.downloaded[filename]) ||
                             (data.keys && data.keys[key]);
                if (isDL) {
                  postDiv.dataset.downloaded = 'true';
                  downloadBtn.innerHTML = '<i class="fas fa-check"></i>';
                  downloadBtn.classList.add('downloaded');
                  downloadBtn.title = 'Delete';
                  
                  // Add hover handlers to swap between check and X icons
                  const mouseEnterHandler = () => {
                    downloadBtn.innerHTML = '<i class="fas fa-times"></i>';
                  };
                  const mouseLeaveHandler = () => {
                    downloadBtn.innerHTML = '<i class="fas fa-check"></i>';
                  };
                  hoverHandlers = { mouseEnterHandler, mouseLeaveHandler };
                  
                  downloadBtn.addEventListener('mouseenter', mouseEnterHandler);
                  downloadBtn.addEventListener('mouseleave', mouseLeaveHandler);
                }
              })
              .catch(err => {
                console.error('Failed to check download status:', err);
                showToast('Error checking download status: ' + err.message, 'error');
              });
            }
            
            // Download button click handler
            downloadBtn.addEventListener('click', async (e) => {
              e.preventDefault();
              e.stopPropagation();
              
              const isDownloaded = postDiv.dataset.downloaded === 'true';
              if (isDownloaded) {
                // Delete from disk and dbStore
                const filename = getFilenameFromUrl(post.imageUrl, post.id);
                try {
                  const response = await fetch('http://localhost:3001/delete-downloaded-image', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ filename, id: post.id })
                  });
                  const data = await response.json();
                  if (!response.ok) {
                    console.warn('HTTP error deleting file', response.status, data.error || data);
                    showToast('Failed to delete file: ' + (data.error || `HTTP ${response.status}`), 'error');
                  } else if (data.success) {
                    // Server already removes DB entry when id is provided to /delete-downloaded-image.
                    if (typeof window.updateAppLoadingDownloadCount === 'function') {
                      window.updateAppLoadingDownloadCount(-1);
                    }

                    postDiv.dataset.downloaded = 'false';
                    downloadBtn.innerHTML = '<i class="fas fa-download"></i>';
                    downloadBtn.classList.remove('downloaded');
                    downloadBtn.title = 'Download';
                    if (hoverHandlers) {
                      downloadBtn.removeEventListener('mouseenter', hoverHandlers.mouseEnterHandler);
                      downloadBtn.removeEventListener('mouseleave', hoverHandlers.mouseLeaveHandler);
                      hoverHandlers = null;
                    }
                  } else {
                    console.warn('Server reported deletion failure:', data.error || data);
                    showToast('Failed to delete file: ' + (data.error || 'unknown'), 'error');
                  }
                } catch (error) {
                  console.error('Failed to delete:', error);
                  showToast('Error deleting file: ' + (error.message || error), 'error');
                }
              } else {
                const currentSearchInput = document.getElementById('search-filter-input')?.value;
                // User requested a download — create toast immediately (before any awaits)
                let toast = null;
                try { toast = window.createDownloadToast(`dl-${post.id}-${Date.now()}`, String(post.id)); if (toast) toast.update(0, 'Queued'); } catch (e) { /* ignore if not available */ }

                // For scraper sources: ALWAYS fetch fresh full details and quality image before downloading
                // Detect by: (1) flag set, OR (2) source is configured as scraper type
                // This ensures we get the best quality regardless of whether details were loaded before
                const sourceConfig = post.source ? booruSourcesManager.getSource(post.source) : null;
                const isScraperPost = post._isScraperPost === true || (sourceConfig && sourceConfig.type === 'scraper');
                
                if (isScraperPost) {
                  try {
                    if (toast) toast.update(0, 'Fetching details...');
                    const detail = await fetchScraperPostDetails(post.id, post.source);
                    
                    // Use returned detail data to update post object
                    if (detail) {
                      if (detail.detailImageUrl) {
                        // Normalize URL: remove double slashes
                        const normalizedUrl = detail.detailImageUrl.replace(/([^:]\/)\/+/g, '$1').trim();
                        post.imageUrl = normalizedUrl;
                      }
                      if (detail.tags && detail.tags.artist && detail.tags.artist.length > 0) {
                        post.artist = detail.tags.artist;
                      }
                      if (detail.tags && detail.tags.artists && detail.tags.artists.length > 0) {
                        post.artist = detail.tags.artists;
                      }
                      if (detail.tags && detail.tags.general && detail.tags.general.length > 0) {
                        post.tags = detail.tags.general;
                      }
                    }
                  } catch (err) {
                    console.error('[Download] Error fetching scraper post details:', err);
                    if (toast) toast.update(0, 'Failed to fetch details');
                    // Continue anyway with what we have
                  }
                }
                
                // Ensure artist is always an array
                if (!Array.isArray(post.artist)) {
                  post.artist = [];
                }
                if (!Array.isArray(post.tags)) {
                  post.tags = [];
                }

                // Download file -> enqueue into download pipeline (with retries)
                const filename = getFilenameFromUrl(post.imageUrl, post.id);

                // Fetch artist if not known
                if (post.artist.length === 0 || post.artist[0] === '?' || !post.artist || post.artist[0] === 'Unknown') {
                  const postId = post.id;
                  const postSource = post.source;
                  try {
                    const fetchedArtists = await fetchArtistForPost(postId, postSource, post.tags);
                    post.artist = Array.isArray(fetchedArtists)
                      ? (fetchedArtists.length ? fetchedArtists : ['Unknown'])
                      : [fetchedArtists || 'Unknown'];
                  } catch (err) {
                    console.error('Error fetching artist for download:', err);
                    showToast('Error fetching artist info: ' + (err.message || err), 'error');
                    post.artist = ['Unknown'];
                  }
                }

                let artist = "Unknown";
                if (post.artist && post.artist.length > 0) {
                  artist = post.artist[0];
                  post.artist.forEach(a => {
                    if (a.toLowerCase() == currentSearchInput?.toLowerCase()) {
                      artist = a;
                    }
                  });
                }

                // Prepare task
                // Check if this post is from the homepage gallery by examining the element
                const gallery = postDiv.closest('.booru-gallery');
                const isFromHomepage = window.isViewingHomepage;

                const task = {
                  postId: post.id,
                  imageUrl: post.imageUrl,
                  filename,
                  postDiv,
                  downloadBtn,
                  progressBar,
                  progressContainer,
                  toast,
                  post: post, // Include full post object for later use
                  fromHomepage: isFromHomepage // Mark if download initiated from homepage gallery
                };

                // Ensure UI shows queued/downloading state immediately
                downloadBtn.innerHTML = '<i class="fas fa-circle-notch fa-spin loading-artist"></i>';
                downloadBtn.disabled = true;
                progressContainer.style.display = 'block';
                progressBar.style.width = '4%';

                // Abort any pending HQ loading for this post
                abortPendingHQLoad(post.id);

                try {
                  // Record download timestamp when initiated (before enqueue)
                  const downloadInitiatedAt = Date.now();
                  
                  await downloadQueue.enqueue(task);

                  // On success: save post to dbStore and update UI (mirror previous behavior)
                  if (typeof dbStore !== 'undefined' && dbStore && post && post.id) {
                    const postToSave = { ...post };
                    postToSave.artist = artist;
                    postToSave.downloadedAt = downloadInitiatedAt;
                    // Explicitly ensure all important fields are included (especially for scraper posts)
                    postToSave.imageUrl = post.imageUrl;
                    postToSave.tags = post.tags;
                    postToSave.artist = post.artist;
                    postToSave.tag_info = post.tag_info;
                    try { await dbStore.saveDownloadedPost(postToSave); } catch (e) { console.warn('Failed to save downloaded post to dbStore', e); }
                  }

                  // finalize UI
                  progressBar.style.width = '100%';
                  setTimeout(() => {
                    postDiv.dataset.downloaded = 'true';
                    
                    // If download was from homepage gallery, clean up older posts from homepage table
                    if (task.fromHomepage && task.post) {
                      cleanupHomepageOlderPosts(task.post).catch(err => {
                        console.warn('Failed to cleanup older posts from homepage:', err);
                      });
                    }
                    
                    // Store file size for coin animation
                    if (task.totalBytes) {
                      postDiv.dataset.fileSize = task.totalBytes;
                      // Trigger coin animation directly after download completes
                      if (typeof window.CoinCollector !== 'undefined' && window.CoinCollector.triggerCoinAnimation) {
                        const mediaElement = postDiv.querySelector('img, video');
                        if (mediaElement) {
                          window.CoinCollector.triggerCoinAnimation(mediaElement, task.totalBytes);
                          // Add downloaded item to the panel
                          if (typeof addDownloadedItemToPanel === 'function') {
                            addDownloadedItemToPanel(mediaElement, post);
                          }
                        }
                      }
                    }
                    downloadBtn.innerHTML = '<i class="fas fa-check"></i>';
                    downloadBtn.classList.add('downloaded');
                    downloadBtn.title = 'Delete';
                    downloadBtn.disabled = false;
                    progressContainer.style.display = 'none';
                    progressBar.style.width = '0%';

                    // Add hover handlers to swap between check and X icons
                    const mouseEnterHandler = () => { downloadBtn.innerHTML = '<i class="fas fa-times"></i>'; };
                    const mouseLeaveHandler = () => { downloadBtn.innerHTML = '<i class="fas fa-check"></i>'; };
                    hoverHandlers = { mouseEnterHandler, mouseLeaveHandler };
                    downloadBtn.addEventListener('mouseenter', mouseEnterHandler);
                    downloadBtn.addEventListener('mouseleave', mouseLeaveHandler);

                    if (task.toast) task.toast.done(true, 'Completed', post.imageUrl);
                  }, 300);
                } catch (error) {
                  // Failed after retries
                  console.error('Download failed after retries:', error);
                  downloadBtn.innerHTML = '<i class="fas fa-download"></i>';
                  downloadBtn.disabled = false;
                  progressContainer.style.display = 'none';
                  progressBar.style.width = '0%';
                  if (task.toast) task.toast.done(false, 'Failed');
                  const _dlErrMsg = error && error.message ? error.message : 'unknown';
                  
                  // Show download failure toast with retry and discard options
                  showDownloadFailureToast(
                    () => {
                      // Retry callback - click download button again
                      downloadBtn.click();
                    },
                    () => {
                      // Discard callback - nothing needed, user dismissed it
                    }
                  );
                }
              }
            });
            
            // Middle mouse button handler
            postDiv.addEventListener('mousedown', (e) => {
              if (e.button === 1) {
                e.preventDefault();
                e.stopPropagation();
                downloadBtn.click();
                return false;
              }
            });
            
            imageContainer.appendChild(downloadBtn);
            imageContainer.appendChild(progressContainer);
            postDiv.appendChild(imageContainer);

            postsContainer.appendChild(postDiv);
          });

          // Update tags for current post
          updateTags();
        }

        // Update tags sidebar with current post tags
        function updateTags() {
          if (posts[currentPostIndex]) {
            const post = posts[currentPostIndex];
            tagsContent.innerHTML = '';

            if (post.tags && post.tags.length > 0) {
              // Build lookup maps from tag_influences for quick access
              const tagInfluences = post.tag_influences || { favorite_tags: [], commonly_downloaded_tags: [], both: [] };
              
              // Create sets/maps for quick lookup
              const favoriteTags = new Set(tagInfluences.favorite_tags.map(t => t.toLowerCase()));
              const bothMap = new Map();
              const commonlyDownloadedMap = new Map();
              
              // Store both tags (with frequency)
              tagInfluences.both.forEach(item => {
                bothMap.set(item.tag.toLowerCase(), item.frequency);
              });
              
              // Store commonly downloaded tags (with frequency)
              tagInfluences.commonly_downloaded_tags.forEach(item => {
                commonlyDownloadedMap.set(item.tag.toLowerCase(), item.frequency);
              });
              
              // Find max frequency for scaling (from both commonly_downloaded and both)
              let maxFrequency = 0;
              tagInfluences.commonly_downloaded_tags.forEach(item => {
                if (item.frequency > maxFrequency) maxFrequency = item.frequency;
              });
              tagInfluences.both.forEach(item => {
                if (item.frequency > maxFrequency) maxFrequency = item.frequency;
              });
              
              // Render tags with styling based on influence
              // First create span elements and compute outlineOpacity, then sort
              const tagSpansWithOpacity = post.tags.map(tag => {
                const decodedTag = decodeHtmlEntities(tag);
                const tagSpan = document.createElement('span');
                tagSpan.className = 'booru-tag';
                tagSpan.textContent = decodedTag;

                const tagLower = decodedTag.toLowerCase();
                
                // Determine outline opacity based on tag category
                let outlineOpacity = 0; // Default: no outline
                
                if (bothMap.has(tagLower)) {
                  // Tag is both favorite AND commonly downloaded - pure white
                  outlineOpacity = 1;
                } else if (favoriteTags.has(tagLower)) {
                  // Tag is a favorite - pure white
                  outlineOpacity = 1;
                } else if (commonlyDownloadedMap.has(tagLower)) {
                  // Tag is commonly downloaded - scale opacity by frequency
                  const frequency = commonlyDownloadedMap.get(tagLower);
                  if (maxFrequency > 0) {
                    outlineOpacity = frequency / maxFrequency;
                  }
                }
                
                // Apply outline styling if tag has influence
                if (outlineOpacity > 0) {
                  tagSpan.style.boxShadow = `inset 0 0 0 2px rgba(233, 69, 96, ${outlineOpacity})`;
                }

                // Add click handler for tag (only works when preview is frozen)
                tagSpan.addEventListener('click', (e) => {
                  if (e.button === 0) { // Middle mouse button
                    e.preventDefault();
                    e.stopPropagation();
                    // Create new tab with this tag
                    if (typeof createNewBooruTab === 'function') {
                      try {
                        const newTabId = createNewBooruTab(decodedTag);
                      } catch (err) {
                        showToast('Failed to create new tab for tag: ' + decodedTag + ' - ' + err.message, 'error');
                      }
                    }
                  }
                });
                
                // Add middle mouse button handler to open new tab with this tag
                tagSpan.addEventListener('mousedown', (e) => {
                  if (e.button === 1) { // Middle mouse button
                    e.preventDefault();
                    e.stopPropagation();
                    // Create new tab with this tag
                    if (typeof createNewBooruTab === 'function') {
                      try {
                        const newTabId = createNewBooruTab(decodedTag);
                      } catch (err) {
                        showToast('Failed to create new tab for tag: ' + decodedTag + ' - ' + err.message, 'error');
                      }
                    }
                  }
                });

                return { tagSpan, outlineOpacity };
              });

              // sort highest outlineOpacity first
              tagSpansWithOpacity.sort((a, b) => b.outlineOpacity - a.outlineOpacity);
              tagSpansWithOpacity.forEach(obj => tagsContent.appendChild(obj.tagSpan));
            } else {
              tagsContent.innerHTML = '<p style="color: #888;">No tags</p>';
            }

            // Update author in footer
            const authorContainer = document.getElementById('shorts-author-container');
            if (authorContainer) {
              authorContainer.innerHTML = '';
              
              // Find artist from tags or set to '?'
              let artistName = '?';
              if (post.tags) {
                const artistTag = post.tags.find(tag => 
                  tag.toLowerCase().startsWith('artist:') || 
                  tag.toLowerCase().includes('(artist)')
                );
                if (artistTag) {
                  artistName = artistTag.replace(/^artist:/i, '').replace(/\(artist\)$/i, '').trim();
                }
              }
              
              // Store artist in post object
              if (!post.artist) {
                post.artist = artistName;
              }

              if (post.artist) {
                for (const artist of post.artist) {

                  const authorTag = document.createElement('span');
                  authorTag.className = 'booru-tag author-tag';
                  authorTag.textContent = artist || artistName;
                  authorTag.style.cursor = 'pointer';

                  // Add click handler for author tag
                  authorTag.addEventListener('click', async (e) => {
                    e.stopPropagation();
                    
                    // If author is '?', fetch the artist from the post page
                    if (authorTag.textContent === '?' && !authorTag.classList.contains('loading')) {
                      const postId = post.id;
                      const postSource = post.source;
                      
                      authorTag.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i>';
                      authorTag.classList.add('loading');
                      
                      try {
                        const fetchedArtists = await fetchArtistForPost(postId, postSource, post.tags);
                        const artistText = Array.isArray(fetchedArtists)
                          ? fetchedArtists.join(', ')
                          : (fetchedArtists || 'Unknown');
                        authorTag.textContent = artistText;
                        authorTag.classList.remove('loading');
                        post.artist = Array.isArray(fetchedArtists)
                          ? (fetchedArtists.length ? fetchedArtists : ['Unknown'])
                          : [fetchedArtists || 'Unknown'];
                      } catch (err) {
                        console.error('Error fetching artist:', err);
                        showToast('Error fetching artist info: ' + (err.message || err), 'error');
                        authorTag.textContent = 'Unknown';
                        authorTag.classList.remove('loading');
                        post.artist = ['Unknown'];
                      }
                    } else {
                      // Author is already loaded, open new tab with this artist
                      if (authorTag.textContent !== '?' && authorTag.textContent !== 'Unknown' && typeof createNewBooruTab === 'function') {
                        createNewBooruTab(authorTag.textContent.trim(), false, authorTag.textContent.trim());
                      }
                    }
                  });

                  // Add middle mouse button handler to open new tab with this artist
                  authorTag.addEventListener('mousedown', async (e) => {
                    if (e.button !== 1) return; // Only middle mouse button
                    
                    e.preventDefault();
                    e.stopPropagation();
                    
                    const currentArtistName = authorTag.textContent.trim();
                    const isLoading = authorTag.classList.contains('loading');
                    
                    // If author is '?', fetch it first
                    if (currentArtistName === '?' && !isLoading) {
                      const postId = post.id;
                      const postSource = post.source;
                      
                      authorTag.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i>';
                      authorTag.classList.add('loading');
                      
                      try {
                        const fetchedArtists = await fetchArtistForPost(postId, postSource, post.tags);
                        const artistText = Array.isArray(fetchedArtists)
                          ? fetchedArtists.join(', ')
                          : (fetchedArtists || 'Unknown');
                        authorTag.textContent = artistText;
                        authorTag.classList.remove('loading');
                        post.artist = Array.isArray(fetchedArtists)
                          ? (fetchedArtists.length ? fetchedArtists : ['Unknown'])
                          : [fetchedArtists || 'Unknown'];
                        
                        // Now open new tab with the found artist
                        if (artistText && artistText !== 'Unknown' && typeof createNewBooruTab === 'function') {
                          createNewBooruTab(artistText, false, artistText);
                        }
                      } catch (err) {
                        console.error('Error fetching artist:', err);
                        showToast('Error fetching artist info: ' + (err.message || err), 'error');
                        authorTag.textContent = 'Unknown';
                        authorTag.classList.remove('loading');
                        post.artist = 'Unknown';
                      }
                    } else if (currentArtistName !== '?' && currentArtistName !== 'Unknown' && !isLoading) {
                      // Author is already loaded and valid, open new tab
                      if (typeof createNewBooruTab === 'function') {
                        createNewBooruTab(currentArtistName, false, currentArtistName);
                      }
                    }
                  });

                  if (authorTag.textContent == 'Unknown') {
                    authorTag.classList.add('unknown-artist');
                  }

                  authorContainer.appendChild(authorTag);
                }
              }

            }

            // Update phone viewport background with current post image (always use preview for blurred background)
            if (scrollerContent) {
              const imageUrl = post.image_url || post.sample_url; // Only use preview, not high quality
              if (imageUrl) {
                const newBgUrl = `url('${imageUrl}')`;
                
                // Crossfade: fade in the next layer while fading out the current one
                if (activeBackgroundLayer === 1) {
                  // Layer 1 is currently visible, fade to layer 2
                  scrollerContent.style.setProperty('--bg-image-url-2', newBgUrl);
                  scrollerContent.style.setProperty('--bg-opacity-2', '1');
                  scrollerContent.style.setProperty('--bg-opacity-1', '0');
                  activeBackgroundLayer = 2;
                } else {
                  // Layer 2 is currently visible, fade to layer 1
                  scrollerContent.style.setProperty('--bg-image-url-1', newBgUrl);
                  scrollerContent.style.setProperty('--bg-opacity-1', '1');
                  scrollerContent.style.setProperty('--bg-opacity-2', '0');
                  activeBackgroundLayer = 1;
                }
              }
            }
          }
          
          // Update index display
          if (postIndexDisplay) {
            postIndexDisplay.textContent = `${currentPostIndex + 1} / ${posts.length}`;
          }
        }

        // Detect scroll snap and log the snapped element index
        function detectSnapPosition() {
          if (!phoneViewport || !postsContainer) return;
          
          const viewportRect = phoneViewport.getBoundingClientRect();
          const viewportCenter = viewportRect.top + viewportRect.height / 2;
          
          const postElements = Array.from(postsContainer.querySelectorAll('.shorts-post'));
          if (postElements.length === 0) return;
          
          // Find which post is closest to the viewport center
          let closestIndex = 0;
          let closestDistance = Infinity;
          
          postElements.forEach((post, index) => {
            const postRect = post.getBoundingClientRect();
            const postCenter = postRect.top + postRect.height / 2;
            const distance = Math.abs(viewportCenter - postCenter);
            
            if (distance < closestDistance) {
              closestDistance = distance;
              closestIndex = index;
            }
          });
          
          // Only update if the index changed
          if (closestIndex !== currentPostIndex) {

            // Log snap event with additional info
            const totalPosts = postElements.length;
            const isLastPost = closestIndex === totalPosts - 1;
            const isSecondToLast = closestIndex === totalPosts - 2;
            
            if (isLastPost || isSecondToLast) {
              fetchPosts(); // Fetch more posts when nearing the end
            }

            currentPostIndex = closestIndex;
            updateTags();
          }
        }

        // Handle scroll events with debouncing
        let snapDetectionTimeout = null;
        function handleScroll() {
          // Clear previous timeout
          if (snapDetectionTimeout) {
            clearTimeout(snapDetectionTimeout);
          }
          
          // Detect snap after scrolling stops (scrollend is not widely supported yet)
          snapDetectionTimeout = setTimeout(() => {
            detectSnapPosition();
          }, 150);
        }

        // Add scroll listener to phoneViewport
        if (phoneViewport) {
          phoneViewport.addEventListener('scroll', handleScroll, { passive: true });
          
          // Also try to use scrollend event if supported (newer browsers)
          if ('onscrollend' in phoneViewport) {
            phoneViewport.addEventListener('scrollend', detectSnapPosition, { passive: true });
          }
        }

        // Initial load
        fetchPosts();
        
        // Save scroller state
        if (window.debouncedSave) window.debouncedSave();
      }

    });
  }

  // Add handler for show-homepage-btn
  const showHomepageBtn = document.getElementById('show-homepage-btn');
  if (showHomepageBtn) {
    showHomepageBtn.addEventListener('click', async () => {
      await showHomepage();
    });
  }
  
  // When switching to a booru tab, revert downloads gallery UI changes
  document.getElementById('booru-tabs-container')?.addEventListener('click', (e) => {

    setTimeout(() => {
      const artistSection = document.querySelector('.control-section-artist');
      if (artistSection) artistSection.style.display = 'none';
      const sourceSection = document.querySelector('.control-section-source');
      if (sourceSection) sourceSection.style.display = 'none';
    }, 200);

    const galleryWrapper = document.getElementById('gallery-wrapper');
    const artistSeperators = galleryWrapper.querySelectorAll('.artist-separator');
    artistSeperators.forEach(sep => sep.remove());


    const tabBtn = e.target.closest('.booru-tab-item');
    if (!tabBtn) return;
    let tabId = tabBtn.dataset.tabId;

    const scrollerContent = document.getElementById('scroller-content');
    if (scrollerContent) {
      scrollerContent.style.display = 'none'; // Hide instead of removing
    }

    const booruContent = document.getElementById('booru-content');
    if (booruContent) {
      booruContent.style.display = 'block';
    }
    
    // Always remove active classes from downloads and scroller buttons when switching to a booru tab
    const showDownloadsBtn = document.getElementById('show-downloads-gallery-btn');
    const showScrollerBtn = document.getElementById('show-scroller-btn');
    const showHomepageBtn = document.getElementById('show-homepage-btn');
    if (showDownloadsBtn) showDownloadsBtn.classList.remove('active');
    if (showScrollerBtn) showScrollerBtn.classList.remove('active');
    if (showHomepageBtn) showHomepageBtn.classList.remove('active');
    
    // Restore controls when exiting homepage mode
    if (window.isViewingHomepage) {
      window.isViewingHomepage = false;
      window.hasMoreResults = false; // Disable pagination when exiting homepage
      // Save state change
      if (window.debouncedSave) window.debouncedSave();
    }
    
    // Restore controls when exiting scroller mode
    if (window.isViewingScroller) {
      window.isViewingScroller = false;
      // Save state change
      if (window.debouncedSave) window.debouncedSave();
    }
    
    if (window.isViewingDownloadsGallery) {
      // Cleanup downloads-specific elements
      const shuffleBtn = document.getElementById('downloads-shuffle-btn');
      if (shuffleBtn) shuffleBtn.remove();
      const sortArtistBtn = document.getElementById('downloads-sort-artist-btn');
      if (sortArtistBtn) sortArtistBtn.remove();
      const downloadsDateSortSection = document.querySelector('.control-section-downloads-date-order');
      if (downloadsDateSortSection) downloadsDateSortSection.remove();
      const downloadsMediaTypeSection = document.querySelector('.control-section-downloads-media-type');
      if (downloadsMediaTypeSection) downloadsMediaTypeSection.remove();
      const downloadsSidebar = document.getElementById('downloads-sidebar');
      if (downloadsSidebar) downloadsSidebar.remove();
      window.downloadsGalleryOriginalPosts = null;
      
      // Reset downloads pagination state
      window.allDownloadedPosts = null;
      window.downloadsPaginationIndex = 0;
      
      // Remove downloads gallery class
      const booruGallery = document.getElementById('booru-gallery');
      if (booruGallery) {
        booruGallery.classList.remove('downloads-gallery');
      }
      
      // Restore search input event
      const searchInput = document.getElementById('search-filter-input');
      if (searchInput) {
        if (searchInput._downloadsSearchHandler) {
          searchInput.removeEventListener('input', searchInput._downloadsSearchHandler);
          delete searchInput._downloadsSearchHandler;
        }
      }
      
      // Restore the selected booru tab's state
      // Debug: print all tab IDs in DOM
      const domTabIds = Array.from(document.querySelectorAll('.booru-tab-item')).map(el => el.dataset.tabId);
      if (tabId && typeof window.switchToTab === 'function') {
        // Then switch to the tab after a short delay
        // Restore search input and source select to tab state before switching
        const tabsArr = (typeof booruTabs !== 'undefined' && booruTabs.length) ? booruTabs : (window.booruTabs || []);
        const tab = tabsArr.find(t => t.id === tabId);
        if (tab) {
          // Restore search input
          const searchInput = document.getElementById('search-filter-input');
          if (searchInput) {
            searchInput.value = tab.state?.searchTags || '';
            if (searchInput.value.toLowerCase() == 'search' || searchInput.value.toLowerCase() == 'new tab') searchInput.value = '';
            // Dispatch event to trigger search when restoring tab state
            if (searchInput.value) {
              searchInput.dispatchEvent(new Event('input', { bubbles: true }));
            }
          }
          // Restore source select
          const sourceSelect = document.getElementById('booru-source-select');
          if (sourceSelect && tab.state?.source) {
            sourceSelect.value = tab.state.source;
          }
        }
        setTimeout(() => {
          window.switchToTab(tabId);
        }, 200);
      }
      window.isViewingDownloadsGallery = false;
    }
  });
  if (booruSourceSelect) {
    booruSourceSelect.addEventListener('change', () => {
      handleSourceChange();
      debouncedSettingsSave();
      // Auto-load gallery when source changes
      if (booruGallery) {
        loadBooruImages(false);
      }
    });
  }
  
  if (booruSettingsBtn) {
    booruSettingsBtn.addEventListener('click', toggleApiSettings);
  }
  
  if (closeApiModalBtn) {
    closeApiModalBtn.addEventListener('click', closeApiSettings);
  }
  
  // Close modal when clicking overlay
  if (apiSettingsModal) {
    apiSettingsModal.querySelector('.modal-overlay').addEventListener('click', closeApiSettings);
  }
  
  // Toggle advanced controls
  const toggleAdvancedBtn = document.getElementById('toggle-advanced');
  const advancedControls = document.getElementById('advanced-controls');
  if (toggleAdvancedBtn && advancedControls) {
    toggleAdvancedBtn.addEventListener('click', () => {
      const isVisible = advancedControls.style.display !== 'none';
      advancedControls.style.display = isVisible ? 'none' : 'block';
      toggleAdvancedBtn.querySelector('i').className = isVisible ? 'fas fa-sliders-h' : 'fas fa-times';
    });
  }
  
  if (saveApiCredentialsBtn) {
    saveApiCredentialsBtn.addEventListener('click', saveApiCredentials);
  }

  if (userIdInput) {
    userIdInput.addEventListener('input', () => {
      syncAuthInputsFromApiSettings();
    });
  }
  if (apiKeyInput) {
    apiKeyInput.addEventListener('input', () => {
      syncAuthInputsFromApiSettings();
    });
  }
  if (sourceAuthUserIdInput) {
    sourceAuthUserIdInput.addEventListener('input', () => {
      syncAuthInputsFromSourceModal();
    });
  }
  if (sourceAuthApiKeyInput) {
    sourceAuthApiKeyInput.addEventListener('input', () => {
      syncAuthInputsFromSourceModal();
    });
  }

  document.addEventListener('booru-sources-updated', (event) => {
    const sourceId = event?.detail?.sourceId;
    if (sourceId && sourceId !== window.currentBooruSource) {
      return;
    }
    handleSourceChange();
    loadApiCredentials();
  });
  
  // Load saved API credentials
  loadApiCredentials();
  
  // Load AI filter setting
  loadAiFilterSetting();
  
  // Load GIF animation setting
  loadGifAnimationSetting();
  
  // Load descriptor visibility setting
  loadDescriptorVisibilitySetting();
  
  // Restore gallery quality toggle state from localStorage
  try {
    const savedQualityState = localStorage.getItem('showHighQualityGallery');
    if (savedQualityState !== null) {
      showHighQualityGallery = savedQualityState === 'true';
    }
  } catch (e) {}
  
  if (aiFilterToggleBtn) {
    aiFilterToggleBtn.addEventListener('click', toggleAiFilter);
  }
  
  if (galleryQualityToggleBtn) {
    galleryQualityToggleBtn.addEventListener('click', () => {
      showHighQualityGallery = !showHighQualityGallery;
      // Save to localStorage
      try {
        localStorage.setItem('showHighQualityGallery', showHighQualityGallery.toString());
      } catch (e) {}
      // clear any cached previews so they reflect the new quality immediately
      if (window._previewCache) window._previewCache.clear();

      updateGalleryQualityButton();
      updateGalleryImageQuality();
    });
    updateGalleryQualityButton();
  }
  
  // Wire up GIF animation setting checkbox
  const animateGifsCheckbox = document.getElementById('animate-gifs-enabled');
  if (animateGifsCheckbox) {
    animateGifsCheckbox.addEventListener('change', () => {
      animateGifs = animateGifsCheckbox.checked;
      saveGifAnimationSetting();
    });
  }
  
  // Wire up descriptor visibility setting checkbox
  const showDescriptorCheckbox = document.getElementById('show-descriptor-enabled');
  if (showDescriptorCheckbox) {
    showDescriptorCheckbox.addEventListener('change', () => {
      saveDescriptorVisibilitySetting(showDescriptorCheckbox.checked);
    });
  }
  
  if (reloadBooruBtn) {
    reloadBooruBtn.addEventListener('click', async () => {
      if (window.isViewingHomepage) {

        // Clear homepage table before reloading
        try {
          await fetch('http://localhost:3001/api/db/settings/homepage-data', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify([])
          });
        } catch (error) {
          console.warn('⚠️ Error clearing homepage data:', error.message);
        }

        // Show loading spinner immediately in gallery
        const booruGallery = document.getElementById('booru-gallery');
        if (booruGallery) {
          if (typeof $.fn.justifiedGallery !== 'undefined') {
            $(booruGallery).find('img').off('load error');
            $(booruGallery).justifiedGallery('destroy');
          }
          booruGallery.innerHTML = '<i class="fas fa-circle-notch fa-spin image-loader" style="position: relative; color: var(--accent); font-size: 60px; width: 100%; height: 200px; line-height: 200px; text-align: center;"></i>';
        }
        
        // Disable reload button
        reloadBooruBtn.disabled = true;
        reloadBooruBtn.innerHTML = '<i class="fas fa-sync-alt fa-spin"></i>';
        
        // Load posts with fetchNew=true (this will fetch new posts and then load them)
        try {
          await loadHomepagePosts(true);
        } catch (error) {
          console.warn('⚠️ Error reloading homepage:', error.message);
        }
        
        // Re-enable reload button
        reloadBooruBtn.disabled = false;
        reloadBooruBtn.innerHTML = '<i class="fas fa-sync-alt"></i>';
        return;
      }
      
      // Check if we're viewing downloads gallery
      if (window.isViewingDownloadsGallery) {
        if (!window.allDownloadedPosts) {
          showToast('No downloaded posts to load', 'error');
          return;
        }
        
        reloadBooruBtn.disabled = true;
        reloadBooruBtn.innerHTML = '<i class="fas fa-sync-alt fa-spin"></i>';

        cleanupDownloadsGallery();

        const limit = parseInt(document.getElementById('booru-limit-input')?.value) || 100;
        const initialPosts = window.allDownloadedPosts.slice(0, limit);
        const seperateByArtist = document.getElementById('downloads-sort-artist-btn')?.classList.contains('btn-accent');
        
        // For scraper posts, always preload from local files to get correct aspect ratio on reload
        const scraperPostsToPreload = initialPosts.filter(p => p._isScraperPost);
        if (scraperPostsToPreload.length > 0) {
          // Group scraper posts by source and preload each group
          const postsBySource = {};
          scraperPostsToPreload.forEach(p => {
            if (!postsBySource[p.source]) postsBySource[p.source] = [];
            postsBySource[p.source].push(p);
          });
          // Preload for each source - this clears cached aspect ratios and recalculates from local files
          for (const [sourceId, posts] of Object.entries(postsBySource)) {
            // Clear existing aspect ratios to force fresh calculation
            posts.forEach(p => delete p.aspectRatio);
            await preloadScraperThumbnailsForAspectRatio(posts, sourceId);
          }
        }
        
        document.getElementById('search-filter-input')?.dispatchEvent(new Event('input', { bubbles: true }));
        document.getElementById('search-filter-input')?.dispatchEvent(new Event('blur', { bubbles: true }));
        reloadBooruBtn.disabled = false;
        reloadBooruBtn.innerHTML = '<i class="fas fa-sync-alt"></i>';
        showToast('Downloads reloaded', 'success');
      } else if (window.isViewingScroller) {
        // Reset scroller by removing it (will be recreated when clicked again)
        const scrollerContent = document.getElementById('scroller-content');
        if (scrollerContent) {
          scrollerContent.remove();
        }
        // Re-trigger the scroller button to create fresh scroller
        const showScrollerBtn = document.getElementById('show-scroller-btn');
        if (showScrollerBtn) {
          showScrollerBtn.click();
        }
      } else {
        // Normal booru reload - clear current active tab's cache
        window.booruPosts = [];
        window.hasMoreResults = true;
        window.totalResultCount = null;
        booruPaginationToken = null;
        
        // Clear cached posts from current active tab
        if (activeTabId && window.booruTabs && Array.isArray(window.booruTabs)) {
          const activeTab = window.booruTabs.find(tab => tab.id === activeTabId);
          if (activeTab) {
            activeTab.booruPosts = [];
            activeTab.hasMoreResults = true;
            activeTab.totalResultCount = null;
            activeTab.paginationToken = null;
          }
        }
        
        debouncedSettingsSave();
        await loadBooruImages(false);
      }
    });
  }
  
  if (booruSortSelect) {
    booruSortSelect.addEventListener('change', () => {
      debouncedSettingsSave();
      if (booruGallery && booruGallery.children.length > 0) {
        loadBooruImages(false);
      }
    });
  }

  let _hqRestoreResizeTimeout = null;
  
  // Image size slider listener
  if (typeof imageSizeSlider !== 'undefined' && imageSizeSlider) {
    window._lastGalleryType = 'booru'; // 'booru' or 'downloads'
    imageSizeSlider.addEventListener('input', () => {
      currentImageSize = parseInt(imageSizeSlider.value, 10);
      const minImageSize = Math.min(currentImageSize, 300);
      const borderWidth = minImageSize / 220 * 3;
      // Set the CSS variable for image size on the gallery wrapper instead of document root
      const galleryWrapper = document.getElementById('gallery-wrapper');
      if (galleryWrapper) {
        galleryWrapper.style.setProperty('--booru-image-size', `${minImageSize}px`);
        galleryWrapper.style.setProperty('--booru-image-item-border-width', `${borderWidth}px`);
      } else {
        document.documentElement.style.setProperty('--booru-image-size', `${minImageSize}px`);
        document.documentElement.style.setProperty('--booru-image-item-border-width', `${borderWidth}px`);
      }
      if (typeof imageSizeValue !== 'undefined' && imageSizeValue) {
        imageSizeValue.textContent = `${currentImageSize}px`;
      }
      if (window.isViewingDownloadsGallery) {
        window.sessionDownloadsImageSize = imageSizeSlider.value;
        try {
          localStorage.setItem('downloadsImageSize', imageSizeSlider.value);
        } catch (e) {}
        window._lastGalleryType = 'downloads';
      } else if (window.isViewingDownloadsGallery === false || window.isViewingDownloadsGallery === undefined) {
        // Only update booruImageSize if NOT in downloads gallery
        window.sessionBooruImageSize = imageSizeSlider.value;
        try {
          localStorage.setItem('booruImageSize', imageSizeSlider.value);
        } catch (e) {}
        window._lastGalleryType = 'booru';
      }
      // Update Justified Gallery rowHeight dynamically for all gallery instances in the wrapper
      if (typeof $.fn.justifiedGallery !== 'undefined') {
        const wrapper = galleryWrapper || booruGallery;
        const galleryTargets = galleryWrapper
          ? Array.from(galleryWrapper.querySelectorAll('.booru-gallery'))
          : (booruGallery ? [booruGallery] : []);

        galleryTargets.forEach((gallery) => {
          try {
            const $gallery = $(gallery);
            const isInitialized = $gallery.data('justifiedGallery');
            
            if (isInitialized) {
              // If already initialized, use norewind to update
              $gallery.justifiedGallery('norewind');
            }
            
            // Then apply the config
            $gallery.justifiedGallery({
              rowHeight: currentImageSize,
              maxRowHeight: false,
              margins: getGalleryMargins(),
              lastRow: 'nojustify',
              captions: false,
              waitThumbnailsLoad: false,
              border: 0
            });
          } catch (err) {
            console.error('Error updating justified gallery on size change:', err, gallery);
          }
        });

        if (_hqRestoreResizeTimeout) {
          clearTimeout(_hqRestoreResizeTimeout);
        }
        _hqRestoreResizeTimeout = setTimeout(() => {
          restoreHighQualityGalleryImages();
        }, 120);
      }
    });

    // On load, restore both values
    try {
      const downloadsSize = localStorage.getItem('downloadsImageSize');
      if (downloadsSize !== null) window.sessionDownloadsImageSize = downloadsSize;
      const booruSize = localStorage.getItem('booruImageSize');
      if (booruSize !== null) window.sessionBooruImageSize = booruSize;
    } catch (e) {}

    // When switching to downloads gallery, set last gallery type
    const _origShowDownloadsGallery = window.showDownloadsGallery;
    window.showDownloadsGallery = async function (...args) {
      window._lastGalleryType = 'downloads';
      return await _origShowDownloadsGallery.apply(this, args);
    };
  }
  
  // Keep HQ previews after browser resize or other layout changes
  window.addEventListener('resize', () => {
    if (_hqRestoreResizeTimeout) {
      clearTimeout(_hqRestoreResizeTimeout);
    }
    _hqRestoreResizeTimeout = setTimeout(() => {
      restoreHighQualityGalleryImages();
    }, 120);
  });
  
  // Enter key on search input to execute search
  if (typeof searchFilterInput !== 'undefined' && searchFilterInput) {
    searchFilterInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        // Don't search Booru if viewing downloads gallery
        if (window.isViewingDownloadsGallery) return;
        debouncedSettingsSave();
        if (booruGallery) {
          loadBooruImages(false);
        }
      }
    });
  }
  
  // Handle source change on load (MUST be before loadSavedTotalCount)
  handleSourceChange();
  
  // Load saved total count and display it (AFTER handleSourceChange sets currentBooruSource)
  loadSavedTotalCount();
}

function handleSourceChange() {
  window.currentBooruSource = booruSourceSelect ? booruSourceSelect.value : null;
  
  // Show settings button only for sources that require authentication
  if (booruSettingsBtn) {
    let sourceConfig = null;
    if (typeof booruSourcesManager !== 'undefined' && booruSourcesManager) {
      sourceConfig = booruSourcesManager.getSource(window.currentBooruSource);
    }
    const requiresAuth = sourceConfig?.auth?.required || false;
    booruSettingsBtn.style.display = requiresAuth ? 'inline-flex' : 'none';
  }
  
  // Update API settings modal title and help text from source config
  const apiSettingsTitle = document.getElementById('api-settings-title');
  const apiSettingsHelp = document.getElementById('api-settings-help');
  if (apiSettingsTitle || apiSettingsHelp) {
    const sourceConfig = booruSourcesManager?.getSource(window.currentBooruSource);
    if (apiSettingsTitle && sourceConfig) {
      apiSettingsTitle.innerHTML = `<i class="fas fa-key"></i> ${sourceConfig.name} API Settings`;
    }
    if (apiSettingsHelp && sourceConfig?.auth?.helpText) {
      apiSettingsHelp.textContent = sourceConfig.auth.helpText;
    }
  }
  
  // Close settings modal when switching to sources that don't require auth
  if (apiSettingsModal) {
    const sourceConfig = booruSourcesManager?.getSource(window.currentBooruSource);
    const requiresAuth = sourceConfig?.auth?.required || false;
    if (!requiresAuth) {
      apiSettingsModal.style.display = 'none';
    }
  }
  
  // Update sort options based on source (pass current sort to preserve it if valid)
  const currentSort = booruSortSelect?.value;
  updateSortOptions(currentSort);
  
  // Load credentials for the new source
  loadApiCredentials();
  
  // Note: Don't clear gallery here - this is called during tab switching
  // Only clear when explicitly loading new content
  // booruGallery.innerHTML = '';
  // booruPosts = [];
  // booruPaginationToken = null;
  // hasMoreResults = true;
  // totalResultCount = null;
}

function updateJustifiedGalleries() {
  try {
    let _hqRestoreResizeTimeout = null;
    const wrapper = document.getElementById('gallery-wrapper');
    if (typeof $.fn.justifiedGallery !== 'undefined' && wrapper && galleryWrapper && booruGallery && currentImageSize) {

      const galleryTargets = galleryWrapper
        ? Array.from(galleryWrapper.querySelectorAll('.booru-gallery'))
        : (booruGallery ? [booruGallery] : []);

      galleryTargets.forEach((gallery) => {
        try {
          const $gallery = $(gallery);
          const isInitialized = $gallery.data('justifiedGallery');
          
          if (isInitialized) {
            // If already initialized, use norewind to update
            $gallery.justifiedGallery('norewind');
          }
          
          // Then apply the config
          $gallery.justifiedGallery({
            rowHeight: currentImageSize,
            maxRowHeight: false,
            margins: getGalleryMargins(),
            lastRow: 'nojustify',
            captions: false,
            waitThumbnailsLoad: false,
            border: 0
          });
        } catch (err) {
          console.error('Error initializing justified gallery:', err, gallery);
        }
      });

      if (_hqRestoreResizeTimeout) {
        clearTimeout(_hqRestoreResizeTimeout);
      }
      _hqRestoreResizeTimeout = setTimeout(() => {
        restoreHighQualityGalleryImages();
      }, 120);
    }
  } catch (err) {
    console.error('Error updating justified galleries:', err);
  }
}

window.updateJustifiedGalleries = updateJustifiedGalleries;

function syncAuthInputsFromApiSettings() {
  if (sourceAuthUserIdInput && userIdInput) {
    sourceAuthUserIdInput.value = userIdInput.value;
  }
  if (sourceAuthApiKeyInput && apiKeyInput) {
    sourceAuthApiKeyInput.value = apiKeyInput.value;
  }
}

function syncAuthInputsFromSourceModal() {
  if (userIdInput && sourceAuthUserIdInput) {
    userIdInput.value = sourceAuthUserIdInput.value;
  }
  if (apiKeyInput && sourceAuthApiKeyInput) {
    apiKeyInput.value = sourceAuthApiKeyInput.value;
  }
}

// Toggle API settings modal
function toggleApiSettings() {
  if (apiSettingsModal) {
    const isClosed = apiSettingsModal.style.display === 'none' || !apiSettingsModal.style.display;
    if (isClosed) {
      loadApiCredentials();
      apiSettingsModal.style.display = 'flex';
      return;
    }
    apiSettingsModal.style.display = 'none';
  }
}

// Close API settings modal
function closeApiSettings() {
  if (apiSettingsModal) {
    apiSettingsModal.style.display = 'none';
  }
}

// Save API credentials using session AND into the source config
async function saveApiCredentials() {
  const userId = userIdInput ? userIdInput.value.trim() : '';
  const apiKey = apiKeyInput ? apiKeyInput.value.trim() : '';
  const source = window.currentBooruSource;
  
  if (!userId || !apiKey) {
    showToast('Please enter both User ID and API Key', 'error');
    return;
  }
  
  try {
    // Store in window session object for the source
    if (!window.booruApiCredentials) {
      window.booruApiCredentials = {};
    }
    window.booruApiCredentials[source] = { userId, apiKey };
    
    // Also persist into the source config so they survive session resets
    if (typeof booruSourcesManager !== 'undefined' && booruSourcesManager) {
      const sourceObj = booruSourcesManager.getSource(source);
      if (sourceObj && sourceObj.auth) {
        sourceObj.auth.userId = userId;
        sourceObj.auth.apiKey = apiKey;
        await booruSourcesManager.saveSources();
      }
    }

    // Save to session via debouncedSave
    debouncedSettingsSave();
    
    showToast('API credentials saved successfully', 'success');
    
    // Close the modal
    closeApiSettings();
  } catch (err) {
    console.error('Error saving credentials:', err);
    showToast('Error saving credentials', 'error');
  }
}

// Load API credentials — checks source config first, falls back to session
function loadApiCredentials() {
  try {
    const source = window.currentBooruSource;
    let userId = '';
    let apiKey = '';

    // Primary: load from source config (persisted in dbStore)
    if (typeof booruSourcesManager !== 'undefined' && booruSourcesManager) {
      const sourceObj = booruSourcesManager.getSource(source);
      if (sourceObj?.auth?.userId) userId = sourceObj.auth.userId;
      if (sourceObj?.auth?.apiKey) apiKey = sourceObj.auth.apiKey;
    }

    // Fallback: load from session object (legacy / in-memory)
    if (!userId || !apiKey) {
      const sessionCreds = window.booruApiCredentials?.[source];
      if (sessionCreds?.userId && !userId) userId = sessionCreds.userId;
      if (sessionCreds?.apiKey && !apiKey) apiKey = sessionCreds.apiKey;
    }

    if (userIdInput) userIdInput.value = userId || '';
    if (apiKeyInput) apiKeyInput.value = apiKey || '';
    syncAuthInputsFromApiSettings();

    // Keep window.booruApiCredentials in sync
    if (userId && apiKey) {
      if (!window.booruApiCredentials) window.booruApiCredentials = {};
      window.booruApiCredentials[source] = { userId, apiKey };
    }
  } catch (err) {
    console.error('Error loading credentials:', err);
    showToast('Error loading API credentials: ' + (err.message || err), 'error');
  }
}

// Load AI filter setting from localStorage
function loadAiFilterSetting() {
  try {
    const saved = localStorage.getItem('aiFilterEnabled');
    aiFilterEnabled = saved === 'true'; // OFF by default
    updateAiFilterButton();
  } catch (err) {
    console.error('Error loading AI filter setting:', err);
    showToast('Error loading AI filter setting: ' + (err.message || err), 'error');
    aiFilterEnabled = false;
  }
}

// Save AI filter setting to localStorage
function saveAiFilterSetting() {
  try {
    localStorage.setItem('aiFilterEnabled', aiFilterEnabled.toString());
  } catch (err) {
    console.error('Error saving AI filter setting:', err);
    showToast('Error saving AI filter setting: ' + (err.message || err), 'error');
  }
}

// Update AI filter button appearance
function updateAiFilterButton() {
  if (!aiFilterToggleBtn) return;
  if (!aiFilterEnabled) {
    aiFilterToggleBtn.classList.add('btn-accent');
    aiFilterToggleBtn.title = 'AI Content: ON';
  } else {
    aiFilterToggleBtn.classList.remove('btn-accent');
    aiFilterToggleBtn.title = 'AI Content: OFF';
  }
}

// Update gallery quality button appearance
function updateGalleryQualityButton() {
  if (!galleryQualityToggleBtn) return;
  if (showHighQualityGallery) {
    galleryQualityToggleBtn.classList.add('btn-accent');
    galleryQualityToggleBtn.title = 'Show Low Quality Images';
  } else {
    galleryQualityToggleBtn.classList.remove('btn-accent');
    galleryQualityToggleBtn.title = 'Show High Quality Images';
  }
}

// Load GIF animation setting from localStorage
function loadGifAnimationSetting() {
  try {
    const saved = localStorage.getItem('animateGifs');
    animateGifs = saved === 'true'; // OFF by default
    const checkbox = document.getElementById('animate-gifs-enabled');
    if (checkbox) {
      checkbox.checked = animateGifs;
    }
  } catch (err) {
    console.error('Error loading GIF animation setting:', err);
    animateGifs = false;
  }
}

// Save GIF animation setting to localStorage
function saveGifAnimationSetting() {
  try {
    localStorage.setItem('animateGifs', animateGifs.toString());
  } catch (err) {
    console.error('Error saving GIF animation setting:', err);
  }
}

// Load descriptor visibility setting from localStorage
function loadDescriptorVisibilitySetting() {
  try {
    const saved = localStorage.getItem('showDescriptor');
    window.showDescriptor = saved === null || saved === 'true'; // ON by default
    const checkbox = document.getElementById('show-descriptor-enabled');
    if (checkbox) {
      checkbox.checked = window.showDescriptor;
    }
  } catch (err) {
    console.error('Error loading descriptor visibility setting:', err);
    window.showDescriptor = true;
  }
}

// Save descriptor visibility setting to localStorage
function saveDescriptorVisibilitySetting(isVisible) {
  try {
    window.showDescriptor = isVisible;
    localStorage.setItem('showDescriptor', isVisible.toString());
    if (!isVisible)
      document.getElementById('booru-tab-descriptor').style.display = 'none';
    else
      document.getElementById('booru-tab-descriptor').style.display = 'block';
  } catch (err) {
    console.error('Error saving descriptor visibility setting:', err);
  }
}

// Get descriptor visibility setting
function getSettingForDescriptor() {
  return window.showDescriptor !== false;
}

// Seamlessly update all gallery images to high/low quality
function updateGalleryImageQuality() {
  // Cancel any ongoing quality loading operations
  qualityLoadingTimeouts.forEach(timeoutId => clearTimeout(timeoutId));
  qualityLoadingTimeouts = [];
  pendingHQLoadsByPostId = {};
  
  const items = Array.from(document.querySelectorAll('.booru-image-item img'));
  
  // If turning off quality mode, cancel any ongoing HQ loading but keep current images
  if (!showHighQualityGallery) {
    items.forEach(img => {
      // Remove blur from any images that were loading
      img.style.filter = '';
      
      // Restore download buttons that show loading spinners
      const downloadBtn = img?.parentElement?.querySelector('.booru-download-btn');
      if (downloadBtn && downloadBtn.innerHTML.includes('fa-circle-notch')) {
        const isDownloaded = img.closest('.booru-image-item')?.dataset.downloaded === 'true';
        downloadBtn.innerHTML = isDownloaded ? '<i class="fas fa-times"></i>' : '<i class="fas fa-download"></i>';
      }
    });
    // nothing more to do when lowering quality
    return;
  }
  
  // Sort by vertical position (top to bottom) so images update from top first
  items.sort((a, b) => {
    const rectA = a.getBoundingClientRect();
    const rectB = b.getBoundingClientRect();
    if (rectA.top !== rectB.top) {
      return rectA.top - rectB.top;
    }
    // If on same row, sort by horizontal position (left to right)
    return rectA.left - rectB.left;
  });
  
  // Update images sequentially from top to bottom
  items.forEach((img, index) => {
    // Only update if not a video post
    if (img.dataset.isVideo === 'true' || img.dataset.isGif === 'true') return;

    // Skip if already loaded in high quality - don't blur or reload previously loaded posts
    if (img.dataset.highQualityLoaded === 'true') return;

    let downloadBtn = img?.parentElement?.querySelector('.booru-download-btn');
    let originalDownloadHTML = null;
    if (downloadBtn) {
      originalDownloadHTML = downloadBtn.innerHTML;
      downloadBtn.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i>';
      img.style.filter = 'blur(5px)'; // Blur while loading
    }
    const timeoutId = setTimeout(async () => {
      // For scraper posts: fetch details first to get quality image URL
      if (showHighQualityGallery && img.dataset.isScraperPost === 'true') {
        const postId = img.closest('.booru-image-item')?.dataset.postId;
        const postSource = img.closest('.booru-image-item')?.dataset.postSource;
        
        if (postId && postSource && typeof fetchScraperPostDetails === 'function') {
          try {
            const detail = await fetchScraperPostDetails(postId, postSource, true);
            if (detail && detail.detailImageUrl) {
              const normalizedUrl = detail.detailImageUrl.replace(/([^:]\/)\/+/g, '$1').trim();
              img.dataset.imageUrl = normalizedUrl;
              // if url is video or gif, mark it so we don't try to load HQ preview again
              if (detail.isVideo) {
                img.dataset.isVideo = 'true';
              } else if (detail.isGif) {
                img.dataset.isGif = 'true';
              }
            }
          } catch (err) {
            console.error('Error fetching scraper details for quality toggle:', err);
          }
        }
        if (img.dataset.isVideo === 'true' || img.dataset.isGif === 'true') {
          if (downloadBtn && originalDownloadHTML) {
            downloadBtn.innerHTML = originalDownloadHTML;
          }
          img.style.filter = ''; 
          return;
        }
      }

      const high = img.dataset.imageUrl;
      // Prefer sampleUrl if available (better quality than thumbnail), otherwise fall back to thumbnail
      const low = img.dataset.resolvedThumbnailUrl || img.dataset.sampleUrl || img.dataset.thumbnailUrl;
      const targetSrc = getImageUrl(showHighQualityGallery ? high : low);
      
      // Only update if the URL is actually different
      if (img.src !== targetSrc) {
        // Remove any existing error display from the parent container
        const errorDiv = img.parentElement?.querySelector('div[style*="background: var(--bg-darkest)"]');
        if (errorDiv) {
          errorDiv.remove();
        }
        // Set the new source
        img.src = targetSrc;
        img.onload = () => {
          // Image loaded successfully - store the current quality URL for preview to use
          img.dataset.currentQualityUrl = img.src;
          if (downloadBtn && originalDownloadHTML) {
            downloadBtn.innerHTML = originalDownloadHTML;
          }
          img.style.filter = '';

          img.dataset.highQualityLoaded = true;
          img.dataset.highQualityUrl = img.src;

          // Clean up HQ loading tracking for this post
          const postId = img.closest('.booru-image-item')?.dataset.postId;
          if (postId && pendingHQLoadsByPostId[postId]) {
            delete pendingHQLoadsByPostId[postId];
          }

          // --- Update tab cache with new quality ---
          try {
            const postId = img.closest('.booru-image-item')?.dataset.postId;
            const postSource = img.closest('.booru-image-item')?.dataset.postSource;
            if (window.booruTabs && window.activeTabId) {
              const tab = window.booruTabs.find(t => t.id === window.activeTabId);
              if (tab && Array.isArray(tab.booruPosts)) {
                const post = tab.booruPosts.find(p => String(p.id) === String(postId) && String(p.source) === String(postSource));
                if (post) {
                  post.imageUrl = img.src;
                  post.currentQualityUrl = img.src;
                  if (!showHighQualityGallery && img.dataset.thumbnailUrl) post.imageUrl = img.dataset.thumbnailUrl;
                  if (showHighQualityGallery && img.dataset.imageUrl) post.imageUrl = img.dataset.imageUrl;
                }
              }
            }
          } catch (e) { /* ignore */ }
        }
      } else {
        // URL is the same, just restore UI immediately
        if (downloadBtn && originalDownloadHTML) {
          downloadBtn.innerHTML = originalDownloadHTML;
        }
        img.style.filter = '';
      }
    }, index * 250); // 250ms delay between each image update
    qualityLoadingTimeouts.push(timeoutId);
    
    // Also track by post ID so we can abort it if the post is downloaded
    const postId = img.closest('.booru-image-item')?.dataset.postId;
    if (postId) {
      pendingHQLoadsByPostId[postId] = timeoutId;
    }
  });
}

// Toggle AI filter
function toggleAiFilter() {
  aiFilterEnabled = !aiFilterEnabled;
  saveAiFilterSetting();
  updateAiFilterButton();
  showToast(`AI Filter ${aiFilterEnabled ? 'Enabled' : 'Disabled'}`, 'info');
  
  // Reload gallery with new filter setting
  if (booruGallery && booruGallery.children.length > 0) {
    loadBooruImages(false);
  }
}

// Load saved total count from localStorage
function loadSavedTotalCount() {
  try {
    const savedCount = localStorage.getItem('booruTotalCount');
    const savedSource = localStorage.getItem('booruCountSource');
    
    // Only use saved count if source matches current source
    if (savedCount && savedSource === window.currentBooruSource) {
      window.totalResultCount = parseInt(savedCount);
      updateTotalCountDisplay();
    }
  } catch (err) {
    console.error('Error loading saved count:', err);
    showToast('Error loading saved total count: ' + (err.message || err), 'error');
  }
}

// Save total count to localStorage
function saveTotalCount() {
  try {
    if (totalResultCount !== null && totalResultCount > 0) {
      localStorage.setItem('booruTotalCount', totalResultCount.toString());
      localStorage.setItem('booruCountSource', window.currentBooruSource);
    }
  } catch (err) {
    console.error('Error saving count:', err);
    showToast('Error saving total count: ' + (err.message || err), 'error');
  }
}

function updateSortOptions(savedSort) {
  if (!booruSortSelect) return;
  
  booruSortSelect.innerHTML = '';
  
  // All booru sources use date/score sorting
  ['date', 'score'].forEach(val => {
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = val.charAt(0).toUpperCase() + val.slice(1);
    booruSortSelect.appendChild(opt);
  });
  
  // Restore saved sort if provided and valid
  if (savedSort) {
    const optionExists = Array.from(booruSortSelect.options).some(opt => opt.value === savedSort);
    if (optionExists) {
      booruSortSelect.value = savedSort;
    }
  }
}

// Expose updateSortOptions globally
window.updateSortOptions = updateSortOptions;

// Preload scraper thumbnails to extract aspect ratios BEFORE rendering gallery
// This ensures createBooruImageElement is called with correct aspect ratio data
// instead of having to default to 1:1 and wait for images to load
async function preloadScraperThumbnailsForAspectRatio(posts, sourceId) {
  if (!posts || posts.length === 0) return;
  
  // Get source config to check if aspect ratio should be inverted
  let sourceConfig = null;
  if (sourceId && typeof booruSourcesManager !== 'undefined' && booruSourcesManager.sources) {
    sourceConfig = booruSourcesManager.sources.find(s => s.id === sourceId);
  }
  
  // Create promises to preload all thumbnail images/videos
  const preloadPromises = posts.map(post => {
    return new Promise((resolve) => {
      if (!post.thumbnailUrl || post.aspectRatio) {
        // Skip if no thumbnail URL or already has aspect ratio
        resolve();
        return;
      }
      
      // Detect if this is a video by file extension
      const thumbnailUrl = getImageUrl(post.thumbnailUrl);
      const isVideo = /\.(mp4|webm|ogv|mov|avi|flv|mkv)$/i.test(thumbnailUrl);
      
      if (isVideo) {
        // For videos, use video element to extract dimensions
        const video = document.createElement('video');
        
        const onLoadedMetadata = () => {
          if (video.videoWidth && video.videoHeight) {
            let aspectRatio = video.videoWidth / video.videoHeight;
            
            // Invert aspect ratio if the source config specifies it
            if (sourceConfig && sourceConfig.gallery?.invertAspectRatio) {
              aspectRatio = video.videoHeight / video.videoWidth;
            }
            
            post.aspectRatio = aspectRatio;
          }
          cleanup();
        };
        
        const onError = () => {
          // If video fails to load, keep default aspect ratio
          cleanup();
        };
        
        const cleanup = () => {
          video.removeEventListener('loadedmetadata', onLoadedMetadata);
          video.removeEventListener('error', onError);
          video.src = '';
          resolve();
        };
        
        video.addEventListener('loadedmetadata', onLoadedMetadata);
        video.addEventListener('error', onError);
        video.crossOrigin = 'anonymous';
        video.src = thumbnailUrl;
      } else {
        // For images, use image element (existing logic)
        const img = new Image();
        img.onload = () => {
          // Extract and store aspect ratio from natural dimensions
          if (img.naturalWidth && img.naturalHeight) {
            let aspectRatio = img.naturalWidth / img.naturalHeight;
            
            // Invert aspect ratio if the source config specifies it
            if (sourceConfig && sourceConfig.gallery?.invertAspectRatio) {
              aspectRatio = img.naturalHeight / img.naturalWidth;
            }
            
            post.aspectRatio = aspectRatio;
          }
          resolve();
        };
        img.onerror = () => {
          // If thumbnail fails to load, keep default aspect ratio
          resolve();
        };
        
        // Start loading thumbnail
        img.src = thumbnailUrl;
      }
    });
  });
  
  // Wait for all thumbnails to load (with timeout to prevent hanging)
  try {
    await Promise.race([
      Promise.all(preloadPromises),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), 5000))
    ]);
  } catch (err) {
    // Continue anyway - some aspect ratios may be extracted, others will default to 1:1
    // and be corrected when images load in the gallery
  }
}

// Start background async fetching of post details for all scraper posts in the gallery
// This ensures tags, artists, and full-quality images are available without requiring hover
function startBackgroundScraperDetailFetching(posts) {
  const scraperPostsToFetch = [];
  
  posts.forEach(post => {
    if (!post.source) return;
    
    const sourceConfig = booruSourcesManager?.getSource(post.source);
    if (sourceConfig?.type !== 'scraper') return;
    
    const domElement = document.querySelector(`[data-post-id="${normalizePostId(post.id)}"][data-post-source="${post.source}"]`);
    const mediaElement = domElement?.querySelector('img');
    
    if (!domElement || !mediaElement) return;
    
    const hasTags = mediaElement.dataset.tags && mediaElement.dataset.tags !== 'loading...';
    if (hasTags) return;
    
    scraperPostsToFetch.push({ id: post.id, source: post.source });
  });
  
  scraperPostsToFetch.forEach(({ id, source }) => {
    scraperDetailQueue.enqueue(id, source).catch(() => {});
  });
}

// Parse tags to separate blacklist tags (with !) from regular tags
function parseTagsAndBlacklist(searchTags) {
  // Start with constant blacklist if AI filter is enabled
  const blacklistTags = aiFilterEnabled ? [...CONSTANT_BLACKLIST] : [];
  
  if (!searchTags) return { searchTags: '', searchTagsArray: [], blacklistTags: blacklistTags };
  
  const tags = searchTags.trim().split(/\s+/);
  const regularTags = [];
  
  tags.forEach(tag => {
    if (tag.startsWith('!') || tag.startsWith('-')) {
      // Remove ! or - prefix and add to blacklist
      const cleanTag = tag.substring(1).toLowerCase();
      if (cleanTag) blacklistTags.push(cleanTag);
    } else if (tag) {
      regularTags.push(tag);
    }
  });
  
  return {
    searchTags: regularTags.join(' '),
    searchTagsArray: regularTags,
    blacklistTags: blacklistTags
  };
}

async function logNewArtistPostsSinceLastCheckedOut() {
  const sourceId = window.currentBooruSource || (document.getElementById('booru-source-select')?.value || null);
  const searchInput = document.getElementById('search-filter-input');
  const rawSearchTags = searchInput ? searchInput.value.trim() : '';
  const { searchTagsArray } = parseTagsAndBlacklist(rawSearchTags);

  if (!sourceId || typeof dbStore === 'undefined' || !dbStore) {
    return;
  }

  if (!searchTagsArray || searchTagsArray.length !== 1) {
    return;
  }

  const artistName = searchTagsArray[0].trim();
  if (!artistName) {
    return;
  }

  try {
    const artistRecord = await dbStore.getDownloadedArtist(artistName);

    if (!artistRecord || !artistRecord.artist) {
      return;
    }

    const recordArtistName = String(artistRecord.artist || '').toLowerCase();
    const selectedArtistName = artistName.toLowerCase();
    if (recordArtistName !== selectedArtistName) {
      return;
    }

    const recordSource = String(artistRecord.last_download_source || artistRecord.last_checked_out_source || '').toLowerCase();

    const rawTimestamp = artistRecord.last_checked_out ?? artistRecord.last_download_date ?? artistRecord.last_checkout_date ?? null;
    const timestamp = rawTimestamp == null || rawTimestamp === undefined || rawTimestamp === '' ? null : Number(rawTimestamp);
    
    const matchedPosts = (window.booruPosts || []).map(post => {
      const createdAt = Number(post?.createdAt ?? post?.created_at ?? post?.dataCreatedAt ?? 0);
      const isNewer = Number.isFinite(createdAt) && (timestamp === null || createdAt > timestamp);
      post.isNewArtistPost = !!isNewer;
      return {
        post,
        isNewer,
        createdAt
      };
    }).filter(entry => entry.isNewer);

    const candidatePosts = matchedPosts.map(({ post, createdAt }) => ({
      id: post.id,
      source: post.source,
      createdAt: post.createdAt,
      dataCreatedAt: post.createdAt ?? post.dataCreatedAt,
      title: post.title || '',
      createdAtValue: createdAt
    }));

    if (candidatePosts.length === 0) {
      return;
    }
  } catch (error) {
    console.warn(`[artist-checkout] Failed to inspect artist search for ${artistName}:`, error);
  }
}

// Filter posts based on blacklist tags
function filterBlacklistedPosts(posts, blacklistTags) {
  if (!blacklistTags || blacklistTags.length === 0) return posts;

  // normalize blacklist to lowercase for comparison
  const lowerBlacklist = blacklistTags.map(t => t.toLowerCase());

  return posts.filter(post => {
    const postTags = post.tags.map(t => t.toLowerCase());
    // Exclude post if it contains any blacklisted tag EXACTLY
    return !lowerBlacklist.some(bl => postTags.includes(bl));
  });
}

// Tag suggestions management
function decodeHtmlEntities(text) {
  const textarea = document.createElement('textarea');
  textarea.innerHTML = text;
  return textarea.value;
}

async function loadTagSuggestions() {
  try {
    const response = await fetch('http://localhost:3001/load-tag-suggestions');
    if (response.ok) {
      window.tagSuggestions = await response.json();
      // Decode HTML entities in existing tags and sort
      Object.keys(window.tagSuggestions).forEach(source => {
        window.tagSuggestions[source] = window.tagSuggestions[source]
          .map(decodeHtmlEntities)
          .filter((tag, index, arr) => arr.indexOf(tag) === index) // Remove duplicates
          .sort();
      });
    } else {
      window.tagSuggestions = {};
    }
  } catch (err) {
    console.error('Error loading tag suggestions:', err);
    showToast('Error loading tag suggestions: ' + (err.message || err), 'error');
    window.tagSuggestions = {};
  }
}

async function queryTagSuggestions(source, prefix = '', limit = 10) {
  const query = new URL('http://localhost:3001/load-tag-suggestions');
  query.searchParams.set('source', source);
  if (prefix) query.searchParams.set('prefix', prefix);
  query.searchParams.set('limit', String(limit));

  const response = await fetch(query.toString());
  if (!response.ok) throw new Error('Failed to get tag suggestions');
  return response.json();
}

// Debounced save to improve performance
let saveTagSuggestionsTimeout = null;
async function debouncedSaveTagSuggestions() {
  if (saveTagSuggestionsTimeout) clearTimeout(saveTagSuggestionsTimeout);
  saveTagSuggestionsTimeout = setTimeout(async () => {
    try {
      const response = await fetch('http://localhost:3001/save-tag-suggestions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(window.tagSuggestions)
      });
      if (!response.ok) {
        console.error('Failed to save tag suggestions');
        showToast('Failed to save tag suggestions', 'error');
      }
    } catch (err) {
      console.error('Error saving tag suggestions:', err);
      showToast('Error saving tag suggestions: ' + (err.message || err), 'error');
    }
  }, 1000); // Save after 1 second of inactivity
}

function updateTagSuggestions(source, posts) {
  if (!window.tagSuggestions[source]) {
    window.tagSuggestions[source] = [];
  }
  const existingTags = new Set(window.tagSuggestions[source]);
  posts.forEach(post => {
    if (post.tags && Array.isArray(post.tags)) {
      post.tags.forEach(tag => {
        if (tag && typeof tag === 'string' && !existingTags.has(tag)) {
          existingTags.add(tag);
          window.tagSuggestions[source].push(tag);
        }
      });
    }
  });
  // Keep sorted for performance
  window.tagSuggestions[source].sort();
  // Debounced save to avoid excessive writes
  debouncedSaveTagSuggestions();
}

// Load images based on current source
async function loadBooruImages(append = false) {
  if (!append) {
    // new gallery load, drop any existing preview cache to avoid stale thumbnails
    if (window._previewCache) window._previewCache.clear();
  }

  // Only block infinite scroll, not reload/search/buttons
  booruTotalCount.style.display = 'none';
  ('[LOAD] loadBooruImages called:', { append, isLoadingBooru, hasMore: window.hasMoreResults, source: window.currentBooruSource });

  // Abort any ongoing request
  if (currentAbortController) {
    currentAbortController.abort();
  }
  currentAbortController = new AbortController();
  
  isLoadingBooru = true;
  window.isViewingDownloadsGallery = false;
  window.isViewingHomepage = false;
  
  // Add current query to history (if not appending and query is not empty)
  if (!append) {
    const searchInput = document.getElementById('search-filter-input');
    const sourceSelect = document.getElementById('booru-source-select');
    if (searchInput && sourceSelect) {
      const query = searchInput.value.trim();
      const source = sourceSelect.value;
      if (query && source && typeof addQueryHistoryItemToDOM === 'function') {
        addQueryHistoryItemToDOM(query, source);
      }
    }
  }
  
  // Remove downloads-specific controls
  const downloadsDateSortSection = document.querySelector('.control-section-downloads-date-order');
  if (downloadsDateSortSection) downloadsDateSortSection.remove();
  const downloadsMediaTypeSection = document.querySelector('.control-section-downloads-media-type');
  if (downloadsMediaTypeSection) downloadsMediaTypeSection.remove();
  
  // Reset downloads pagination state
  window.allDownloadedPosts = null;
  window.downloadsPaginationIndex = 0;
  
  try {
    // Use generic loader for all booru sources
    await loadGenericBooru(window.currentBooruSource, append);
    booruTotalCount.style.display = 'block';
  } catch (err) {
    console.error('Error loading booru images:', err);
    const _proxyHint2 = getProxyDownHint(null, err.message);
    showToast(_proxyHint2 ? `Error loading images: ${_proxyHint2}` : 'Error loading images: ' + err.message, 'error');
    debouncedSettingsSave(); // Save state even on error
  } finally {
    setTimeout(() => {
      isLoadingBooru = false;
    }, 1500);
  }

  if (localStorage.getItem('showHighQualityGallery') === 'true') {
    updateGalleryImageQuality();
  }
}

// ============== GENERIC ARTIST FETCHER (Configuration-Driven) ==============

/**
 * Fetch artist for a post using source configuration
 * Handles safe mode automatically based on config
 */
async function fetchArtistForPost(postId, sourceId, tags) {
  try {
    const sourceConfig = booruSourcesManager.getSource(sourceId);
    if (!sourceConfig || !sourceConfig.artist?.tagApiUrl) {
      return ['Unknown'];
    }

    let tagList = [];
    if (Array.isArray(tags)) {
      tagList = tags.filter(t => typeof t === 'string' && t.trim().length > 0);
    } else if (typeof tags === 'string' && tags.trim().length > 0) {
      tagList = tags.trim().split(/\s+/).filter(t => t.length > 0);
    } else if (window.booruPosts) {
      const post = window.booruPosts.find(p => String(p.id) === String(postId) && p.source === sourceId)
        || window.booruPosts.find(p => String(p.id) === String(postId));
      if (post) {
        if (Array.isArray(post.tags)) {
          tagList = post.tags.filter(t => typeof t === 'string' && t.trim().length > 0);
        } else if (typeof post.tags === 'string' && post.tags.trim().length > 0) {
          tagList = post.tags.trim().split(/\s+/).filter(t => t.length > 0);
        }
      }
    }

    if (tagList.length === 0) {
      console.warn(`No tags available to resolve artist for post ${postId}`);
      return [];
    }

    const userId = userIdInput ? userIdInput.value.trim() : '';
    const apiKey = apiKeyInput ? apiKeyInput.value.trim() : '';

    const response = await fetch('http://localhost:3001/api/booru/artist-tags', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceId,
        tags: tagList,
        userId,
        apiKey
      })
    });

    if (!response.ok) {
      let errorBody;
      try { errorBody = await response.json(); } catch (e) { errorBody = { message: await response.text() }; }
      throw new Error(errorBody?.message || `Artist tag lookup failed (${response.status})`);
    }

    const result = await response.json();
    if (!result || !Array.isArray(result.artists)) {
      return [];
    }
    return result.artists;
  } catch (err) {
    console.error(`Error fetching artist for post ${postId} from ${sourceId}:`, err);
    showToast(`Error fetching artist info: ${err.message || err}`, 'error');
    return [];
  }
}

// ============== SCRAPER BOORU LOADER ==============

/**
 * Load booru images from a scraper-type source
 */
async function loadScraperBooru(sourceId, append) {
  if (!booruGallery) return;
  if (booruGallery.classList.contains('downloads-gallery')) return;

  // Capture the current abort controller - use this throughout the function
  // so that we have a stable reference even if currentAbortController changes
  const abortSignal = currentAbortController?.signal;

  const sourceConfig = booruSourcesManager.getSource(sourceId);
  if (!sourceConfig || sourceConfig.type !== 'scraper' || !sourceConfig.scraper) {
    showToast(`Invalid scraper configuration for ${sourceId}`, 'error');
    return;
  }

  const scraper = sourceConfig.scraper;
  const currentTabId = activeTabId;
  const rawSearchTags = searchFilterInput ? searchFilterInput.value.trim() : '';
  const { searchTagsArray, blacklistTags } = parseTagsAndBlacklist(rawSearchTags);

  if (!append) {
    showToast(`Loading images from ${sourceConfig.name}...`, 'info');
    document.getElementById('load-more-icon')?.remove();
    booruGallery.innerHTML = '<i class="fas fa-circle-notch fa-spin image-loader" style="position: relative; color: var(--accent); font-size: 60px; width: 100%; height: 200px; line-height: 200px; text-align: center;"></i>';
    booruGallery.style.height = '300px';
    booruPaginationToken = null;
    window.booruPosts = [];
    window.hasMoreResults = true;
  } else {
    const endMessage = booruGallery.querySelector('.booru-end-message');
    if (endMessage) endMessage.remove();
    document.getElementById('load-more-icon')?.remove();
    if (booruLoading) booruLoading.style.display = 'flex';
  }

  document.getElementById('image-size-slider')?.dispatchEvent(new Event('input'));

  try {
    const configuredPaginationStrategy = scraper.paginationStrategy || 'offset';
    const looksLikePathList = (() => {
      try {
        const pathname = new URL(scraper.listPageUrl).pathname.replace(/\/+$/, '');
        return /\/post\/list(?:\/|$)/i.test(pathname);
      } catch (err) {
        return /\/post\/list(?:\/|$)/i.test((scraper.listPageUrl || '').replace(/\/+$/, ''));
      }
    })();
    const hasQueryInBaseUrl = (() => {
      try {
        return new URL(scraper.listPageUrl).search.length > 0;
      } catch (err) {
        return (scraper.listPageUrl || '').includes('?');
      }
    })();
    const hasExplicitPagePattern = typeof scraper.paginationParam === 'string' && scraper.paginationParam.includes('{page}');
    const paginationStrategy = (
      configuredPaginationStrategy === 'path' ||
      (configuredPaginationStrategy === 'page-number' && looksLikePathList && !hasQueryInBaseUrl && !hasExplicitPagePattern)
    ) ? 'path' : configuredPaginationStrategy;
    const getInitialPathPage = () => {
      try {
        const pathname = new URL(scraper.listPageUrl).pathname.replace(/\/+$/, '');
        const pageMatch = pathname.match(/\/(\d+)$/);
        if (pageMatch) {
          const parsed = parseInt(pageMatch[1], 10);
          if (!Number.isNaN(parsed) && parsed > 0) return parsed;
        }
      } catch (err) {
        // ignore and fall back
      }
      return 1;
    };
    const buildPathListUrl = (pageNumber) => {
      const urlObj = new URL(scraper.listPageUrl);
      const currentPath = urlObj.pathname.replace(/\/+$/, '');
      const listPrefixMatch = currentPath.match(/^(.*\/list)(?:\/.*)?$/i);
      const listPrefix = listPrefixMatch ? listPrefixMatch[1] : currentPath.replace(/\/\d+$/, '');
      const tagString = (searchTagsArray && searchTagsArray.length > 0)
        ? searchTagsArray.join(scraper.searchTagSeparator || ' ')
        : '';
      const pathParts = [listPrefix];
      if (tagString) {
        pathParts.push(encodeURIComponent(tagString));
      }
      pathParts.push(String(pageNumber));
      urlObj.pathname = pathParts.join('/');
      urlObj.search = '';
      return urlObj.toString();
    };

    // Build list page URL with search tags + pagination
    let listUrl = scraper.listPageUrl;
    if (paginationStrategy === 'path') {
      const initialPage = getInitialPathPage();
      const currentPage = append
        ? ((booruPaginationToken !== null && typeof booruPaginationToken !== 'undefined')
          ? parseInt(booruPaginationToken, 10) + 1
          : initialPage)
        : initialPage;
      listUrl = buildPathListUrl(currentPage);
    } else {
      if (searchTagsArray && searchTagsArray.length > 0) {
        const tagString = searchTagsArray.join(scraper.searchTagSeparator || '+');
        const separator = listUrl.includes('?') ? '&' : '?';
        const tagParam = scraper.searchTagParam || 'tags';
        listUrl = `${listUrl}${separator}${tagParam}=${encodeURIComponent(tagString)}`;
      }

      // Add pagination if we're appending (Load More)
      if (append && booruPaginationToken !== null && typeof booruPaginationToken !== 'undefined') {
        const paginationSeparator = listUrl.includes('?') ? '&' : '?';
        if (paginationStrategy === 'offset') {
          const param = scraper.paginationParam || 'pid';
          listUrl = `${listUrl}${paginationSeparator}${param}=${booruPaginationToken}`;
        } else if (paginationStrategy === 'page-number') {
          const nextPage = parseInt(booruPaginationToken, 10) + 1;
          const paginationPattern = (scraper.paginationParam || '').trim();
          if (paginationPattern && paginationPattern.includes('{page}')) {
            listUrl = paginationPattern.startsWith('http')
              ? paginationPattern.replace('{page}', String(nextPage))
              : `${new URL(scraper.listPageUrl).origin}${paginationPattern.replace('{page}', String(nextPage))}`;
          } else {
            const param = paginationPattern || 'page';
            listUrl = `${listUrl}${paginationSeparator}${param}=${nextPage}`;
          }
        }
      }
    }

    // Fetch the list page HTML through proxy first
    const listPageResponse = await proxyFetch(listUrl, { signal: abortSignal });
    if (!listPageResponse.ok) {
      throw new Error(`Failed to fetch list page: ${listPageResponse.status}`);
    }
    const listPageHtml = await listPageResponse.text();

    // Send the HTML to the server scraper endpoint for parsing
    const scrapeResponse = await fetch('http://localhost:3001/api/scraper/fetch-page', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        html: listPageHtml,
        selectors: {
          listPageSelector: scraper.listPageSelector,
          postLinkSelector: scraper.postLinkSelector,
          imageUrlSelector: scraper.imageUrlSelector,
          imageUrlAttribute: scraper.imageUrlAttribute || 'src',
          thumbnailWidthAttribute: scraper.thumbnailWidthAttribute || 'width',
          thumbnailHeightAttribute: scraper.thumbnailHeightAttribute || 'height',
          paginationLastPageSelector: scraper.paginationLastPageSelector,
          paginationStrategy: paginationStrategy,
          paginationParam: scraper.paginationParam,
          postsPerPage: scraper.postsPerPage || 42,
          // New selectors for initial tags and file type extraction
          initialTagsAttribute: scraper.initialTagsAttribute || scraper.listTagsAttribute || scraper.tagsAttribute,
          initialTagsSelector: scraper.initialTagsSelector || scraper.listTagsSelector,
          detailTagTextExtraction: scraper.detailTagTextExtraction || 'text',
          initialFileTypeAttribute: scraper.initialFileTypeAttribute || scraper.listFileTypeAttribute,
          initialFileTypeAttributeValue: scraper.initialFileTypeAttributeValue,
          initialFileTypeGifTag: scraper.initialFileTypeGifTag,
          fullImageUrlSelector: scraper.fullImageUrlSelector || scraper.hqUrlSelector || scraper.highQualityUrlSelector,
          fullImageUrlAttribute: scraper.fullImageUrlAttribute || scraper.hqUrlAttribute || scraper.highQualityUrlAttribute || 'href',
          fullImageUrlTextFilter: scraper.fullImageUrlTextFilter || scraper.hqUrlTextFilter || scraper.highQualityUrlTextFilter
        }
      }),
      signal: abortSignal
    });

    if (!scrapeResponse.ok) {
      throw new Error(`Server returned ${scrapeResponse.status}`);
    }

    const scrapeData = await scrapeResponse.json();
    if (!scrapeData.success) {
      throw new Error(scrapeData.error || 'Failed to scrape list page');
    }

    const scrapedPosts = scrapeData.data.posts || [];
    const rawTotalCount = scrapeData.data.totalCount;
    let totalCount = null;
    if (rawTotalCount !== undefined && rawTotalCount !== null && rawTotalCount !== '') {
      if (typeof rawTotalCount === 'string') {
        const cleaned = rawTotalCount.replace('+', '');
        const parsed = parseInt(cleaned, 10);
        totalCount = Number.isNaN(parsed) ? null : parsed;
      } else if (typeof rawTotalCount === 'number') {
        totalCount = rawTotalCount;
      }
    }
    const postDetailPageUrl = scrapeData.data.postDetailPageUrl;

    // Store detail page URL for later use when fetching post details
    if (postDetailPageUrl) {
      window._scraperDetailPageUrl = postDetailPageUrl;
    }

    // Update total count if available (including 0 as valid)
    if (rawTotalCount !== undefined && rawTotalCount !== null && rawTotalCount !== '') {
      window.totalResultCount = rawTotalCount;
    } else if (!append) {
      // No total count available from source
      window.totalResultCount = null;
    }

    updateTotalCountDisplay();

    if (scrapedPosts.length === 0) {
      window.hasMoreResults = false;
      if (!append) {
        showToast('No matching images', 'error');
      }
      if (booruLoading) booruLoading.style.display = 'none';
      return;
    }

    // Check if we likely have more results
    const postsPerPage = scraper.postsPerPage || 42;
    const loadedSoFar = append ? (window.booruPosts.length + scrapedPosts.length) : scrapedPosts.length;
    if (scrapedPosts.length === 0) {
      window.hasMoreResults = false;
    } else if (totalCount !== null) {
      window.hasMoreResults = loadedSoFar < totalCount;
    } else {
      window.hasMoreResults = scrapedPosts.length >= postsPerPage;
    }

    // Normalize posts for gallery display
    const normalizedPosts = [];
    
    for (let i = 0; i < scrapedPosts.length; i++) {
      if (currentTabId !== activeTabId) {
        showToast('Tab changed during load, discarding results', 'warning');
        return;
      }

      const post = scrapedPosts[i];
      let postUrl = post.url;

      // Make URL absolute if relative
      if (postUrl && !postUrl.startsWith('http')) {
        const baseUrl = new URL(scraper.listPageUrl.split('?')[0]);
        postUrl = baseUrl.origin + (postUrl.startsWith('/') ? '' : '/') + postUrl;
      }

      // Extract post ID from URL
      let postId = null;
      if (postUrl) {
        const urlObj = new URL(postUrl);
        postId = urlObj.searchParams.get('id');
        if (!postId) {
          const pathMatch = postUrl.match(/(?:post|image)[/?#](\d+)/i);
          if (pathMatch) postId = pathMatch[1];
        }
      }
      if (!postId) {
        postId = i;
      }

      let normalizedPost = {
        id: postId,
        source: sourceId,
        url: postUrl,
        thumbnailUrl: post.thumbnailUrl,
        tags: post.initialTags || [],
        artists: [],
        imageUrl: post.imageUrl || post.thumbnailUrl,
        mediaType: post.initialFileType || 'image',
        _scraperDetailsLoaded: false,
        _isScraperPost: true
      };
      
      // Include aspect ratio from server if available
      if (post.aspectRatio) {
        normalizedPost.aspectRatio = post.aspectRatio;
      }

      normalizedPosts.push(normalizedPost);
    }

    // Update pagination token for next load
    if (paginationStrategy === 'path' || paginationStrategy === 'page-number') {
      if (append) {
        if (booruPaginationToken !== null && typeof booruPaginationToken !== 'undefined') {
          booruPaginationToken = parseInt(booruPaginationToken, 10) + 1;
        } else {
          booruPaginationToken = 1;
        }
      } else {
        booruPaginationToken = paginationStrategy === 'path' ? getInitialPathPage() : 1;
      }
    } else {
      // offset pagination token stores next pid offset
      if (append) {
        if (booruPaginationToken !== null && typeof booruPaginationToken !== 'undefined') {
          booruPaginationToken += postsPerPage;
        }
      } else {
        booruPaginationToken = postsPerPage;
      }
    }

    // Merge downloaded posts from database into freshly loaded posts
    // This adds the downloadedAt flag so the gallery shows them as downloaded
    if (typeof dbStore !== 'undefined' && dbStore) {
      try {
        const downloadedBySource = await dbStore.getDownloadedPostsBySource(sourceId);
        const downloadedMap = new Map(downloadedBySource.map(p => [String(p.id), p]));
        
        normalizedPosts = normalizedPosts.map(post => {
          const dbEntry = downloadedMap.get(String(post.id));
          if (dbEntry) {
            // Merge database fields: use downloadedAt and full-quality imageUrl from database
            post.downloadedAt = dbEntry.downloadedAt;
            post.imageUrl = dbEntry.imageUrl; // Full quality URL saved at download time
            post.tags = dbEntry.tags || post.tags;
            post.artists = dbEntry.artists || post.artists;
            post.tag_info = dbEntry.tag_info || post.tag_info;
          }
          return post;
        });
      } catch (err) {
        // Continue anyway - UI will still work, just won't show existing downloads as downloaded
      }
    }

    if (append) {
      window.booruPosts = window.booruPosts.concat(normalizedPosts);
    } else {
      window.booruPosts = normalizedPosts;
      await logNewArtistPostsSinceLastCheckedOut();
    }

    booruGallery.classList.remove('downloads-gallery');
    const artistSection = document.querySelector('.control-section-artist');
    if (artistSection) artistSection.style.display = 'none';
    const sourceSection = document.querySelector('.control-section-source');
    if (sourceSection) sourceSection.style.display = 'none';

    // CRITICAL: Preload thumbnails to extract aspect ratios BEFORE rendering
    // This ensures createBooruImageElement is called with correct aspectRatio data
    await preloadScraperThumbnailsForAspectRatio(normalizedPosts, sourceId);

    renderBooruGallery(normalizedPosts, append);

    document.getElementById('image-size-slider')?.dispatchEvent(new Event('input'));

    if (typeof saveCurrentTabState === 'function') {
      saveCurrentTabState(true);
    }

    if (booruLoading) booruLoading.style.display = 'none';

    if (!append) {
      showToast(`Loaded ${normalizedPosts.length} images from ${sourceConfig.name}`, 'success');
      updateTotalCountDisplay();
    }

    debouncedSettingsSave();
  } catch (err) {
    // Silently handle AbortError - user just switched tabs or cancelled the load
    if (err.name === 'AbortError') {
      if (booruLoading) booruLoading.style.display = 'none';
      return;
    }
    
    console.error(`Scraper load error for ${sourceConfig.name}:`, err);
    if (!append) {
      document.getElementById('load-more-icon')?.remove();
      booruGallery.innerHTML = `<div style="color: var(--text-secondary); min-height: 60px; text-align: center; margin-top: 100px; width: 100%; height: 60px; font-size: 20px;">${err}</div>`;
    }
    if (booruLoading) booruLoading.style.display = 'none';
    const _proxyHint = getProxyDownHint(null, err.message);
    showToast(_proxyHint ? `Failed to load ${sourceConfig.name} images: ${_proxyHint}` : `Failed to load ${sourceConfig.name} images: ` + err.message, 'error');
    throw err;
  }
}

// ============== GENERIC BOORU LOADER (Configuration-Driven) ==============

/**
 * Generic booru loader that uses configuration from booruSourcesManager
 * Replaces all hardcoded source-specific loader functions
 */
async function loadGenericBooru(sourceId, append) {
  if (!booruGallery) return;
  if (booruGallery.classList.contains('downloads-gallery')) return;
  
  // Get source configuration
  const sourceConfig = booruSourcesManager.getSource(sourceId);
  if (!sourceConfig) {
    showToast(`Source configuration not found: ${sourceId}`, 'error');
    console.error('Source not found in database:', sourceId);
    return;
  }
  
  // Route scraper sources to the scraper loader
  if (sourceConfig.type === 'scraper') {
    return loadScraperBooru(sourceId, append);
  }
  
  // Check for API credentials if required
  if (sourceConfig.auth.required) {
    const userId = userIdInput ? userIdInput.value.trim() : '';
    const apiKey = apiKeyInput ? apiKeyInput.value.trim() : '';
    
    if (!userId || !apiKey) {
      booruGallery.innerHTML = `<div style="align-self: center; color: var(--text-secondary); text-align: center; padding: 40px;">Please enter your API key and User ID for ${sourceConfig.name}<br><small>${sourceConfig.auth.helpText || 'Get yours from your account settings'}</small></div>`;
      document.getElementById('load-more-icon')?.remove();
      showToast(`Authentication required for ${sourceConfig.name}: enter User ID and API key`, 'warning');
      return;
    }
  }
  
  const currentTabId = activeTabId;
  const sort = booruSortSelect ? booruSortSelect.value : 'date';
  const limit = booruLimitInput ? parseInt(booruLimitInput.value) : 100;
  const rawSearchTags = searchFilterInput ? searchFilterInput.value.trim() : '';
  
  // Parse tags and blacklist
  const { searchTags, blacklistTags } = parseTagsAndBlacklist(rawSearchTags);
  
  if (!append) {
    showToast(`Loading images from ${sourceConfig.name}...`, 'info');
    document.getElementById('load-more-icon')?.remove();
    booruGallery.innerHTML = '<i class="fas fa-circle-notch fa-spin image-loader" style="position: relative; color: var(--accent); font-size: 60px; width: 100%; height: 200px; line-height: 200px; text-align: center;"></i>';
    booruGallery.style.height = '300px';
    booruPaginationToken = null;
    window.booruPosts = [];
    window.hasMoreResults = true;
  } else {
    // Remove end message if it exists
    const endMessage = booruGallery.querySelector('.booru-end-message');
    if (endMessage) endMessage.remove();
    document.getElementById('load-more-icon')?.remove();
    if (booruLoading) booruLoading.style.display = 'flex';
  }
  
  // Build API URL
  // handle optional 1‑based page start offset
  const startPage = sourceConfig.api.pageStart || 0;
  let page;
  if (append) {
    const base = (booruPaginationToken != null ? booruPaginationToken : startPage);
    page = base + 1;
  } else {
    page = startPage;
  }

  // Build tags with negative tags for blacklist (API-side filtering)
  let allTags = searchTags ? searchTags.replace(/\s+/g, ' ') : '';
  
  // Add blacklist as negative tags
  if (blacklistTags.length > 0) {
    const negativeTags = blacklistTags.map(tag => `-${tag}`).join(' ');
    allTags = allTags ? `${allTags} ${negativeTags}` : negativeTags;
  }
  
  // Handle sort based on config
  if (sort === 'score' && sourceConfig.sort.scoreMethod === 'tags') {
    // Add sort:score to tags
    allTags = allTags ? `${allTags} sort:score` : `sort:score`;
  }
  
  // Fetch total count if this is a fresh load
  if (!append) {
    try {
      const countUrl = buildCountUrl(sourceConfig, allTags);
      const countResponse = await proxyFetch(countUrl, { signal: currentAbortController.signal });
      const countText = await countResponse.text();

      if (isCaptchaPage(countText)) {
        showToast(`${sourceConfig.name} blocked by CAPTCHA — open the site in a browser to solve it`, 'error');
        window.totalResultCount = null;
        if (booruLoading) booruLoading.style.display = 'none';
        window.hasMoreResults = false;
        return;
      }
      
      if (countText && countText.trim().length > 0) {
        window.totalResultCount = parseCount(countText, sourceConfig);
      }
    } catch (err) {
      console.warn('Failed to fetch total count:', err);
      showToast('Failed to fetch total count: ' + (err.message || err), 'error');
      window.totalResultCount = null;
    }
  }
  
  // Build main data URL
  const targetUrl = buildDataUrl(sourceConfig, allTags, limit, page, sort);
  
  try {
    const response = await proxyFetch(targetUrl, { signal: currentAbortController.signal });
    if (!response.ok) {
      const errorText = await response.text();
      console.error(`${sourceConfig.name} API error response:`, errorText);
      // If server returned explicit captcha error JSON
      try {
        const parsed = JSON.parse(errorText);
        if (parsed.error === 'captcha') {
          showToast(`${sourceConfig.name} blocked by CAPTCHA — open the site in a browser to solve it`, 'error');
          window.hasMoreResults = false;
          if (booruLoading) booruLoading.style.display = 'none';
          return;
        }
      } catch (e) {}
      throw new Error(`Failed to fetch ${sourceConfig.name} data: ${response.status} ${response.statusText}`);
    }
    
    // Check if response has content
    const responseText = await response.text();

    if (isCaptchaPage(responseText)) {
      console.log('CAPTCHA detected on count page for', responseText);
      showToast(`${sourceConfig.name} blocked by CAPTCHA — open the site in a browser to solve it`, 'error');
      window.hasMoreResults = false;
      if (booruLoading) booruLoading.style.display = 'none';
      return;
    }
    
    if (!responseText || responseText.trim().length === 0) {
      if (!append) {
        window.totalResultCount = 0;
        updateTotalCountDisplay();
        document.getElementById('load-more-icon')?.remove();
        booruGallery.innerHTML = '<div style="color: var(--text-secondary); text-align: center; width: 100%; padding: 40px;">No images found</div>';
        showToast('No images found', 'info');
      }
      window.hasMoreResults = false;
      if (booruLoading) booruLoading.style.display = 'none';
      return;
    }

    if (currentTabId !== activeTabId) {
      showToast('Tab changed during load, discarding results', 'warning');
      return;
    }
    
    // Parse posts based on config
    let posts = parsePosts(responseText, sourceConfig);
    
    if (!Array.isArray(posts) || posts.length === 0) {
      if (!append) {
        window.totalResultCount = 0;
        updateTotalCountDisplay();
        document.getElementById('load-more-icon')?.remove();
        booruGallery.innerHTML = '<div style="color: var(--text-secondary); text-align: center; width: 100%; padding: 40px;">No images found</div>';
        showToast('No images found', 'error');
      }
      window.hasMoreResults = false;
      if (booruLoading) booruLoading.style.display = 'none';
      return;
    }
    
    booruPaginationToken = page;
    
    // Check if we got fewer results than requested (likely end of results)
    if (posts.length < limit) {
      window.hasMoreResults = false;
    }
    
    // Normalize posts using config field mappings
    let normalizedPosts = normalizePosts(posts, sourceConfig);

    // apply global blacklist filter (settings page)
    if (window.globalBlacklistTags && window.globalBlacklistTags.length > 0) {
      const before = normalizedPosts.length;
      normalizedPosts = filterBlacklistedPosts(normalizedPosts, window.globalBlacklistTags);
      const filteredOut = before - normalizedPosts.length;
      if (filteredOut > 0) {
        showToast(`Filtered out ${filteredOut} blacklisted posts`, 'info');
        // adjust total count display if we know the overall count
        if (!append && window.totalResultCount != null) {
          window.totalResultCount = Math.max(0, window.totalResultCount - filteredOut);
          updateTotalCountDisplay();
        }
      }
    }
    
    // Merge downloaded posts from database into freshly loaded posts
    // This adds the downloadedAt flag so the gallery shows them as downloaded
    if (typeof dbStore !== 'undefined' && dbStore) {
      try {
        const downloadedBySource = await dbStore.getDownloadedPostsBySource(sourceId);
        const downloadedMap = new Map(downloadedBySource.map(p => [String(p.id), p]));
        
        normalizedPosts = normalizedPosts.map(post => {
          const dbEntry = downloadedMap.get(String(post.id));
          if (dbEntry) {
            // Merge database fields: use downloadedAt and full-quality imageUrl from database
            post.downloadedAt = dbEntry.downloadedAt;
            post.imageUrl = dbEntry.imageUrl; // Full quality URL saved at download time
            post.tags = dbEntry.tags || post.tags;
            post.artists = dbEntry.artists || post.artists;
            post.tag_info = dbEntry.tag_info || post.tag_info;
          }
          return post;
        });
      } catch (err) {
        // Continue anyway - UI will still work, just won't show existing downloads as downloaded
      }
    }
    
    // No client-side filtering needed - API handles it
    if (normalizedPosts.length === 0 && !append) {
      window.totalResultCount = 0;
      updateTotalCountDisplay();
      document.getElementById('load-more-icon')?.remove();
      booruGallery.innerHTML = '<div style="color: var(--text-secondary); text-align: center; width: 100%; padding: 40px;">No images found</div>';
      showToast('No matching images', 'error');
      if (booruLoading) booruLoading.style.display = 'none';
      return;
    }
    
    if (append) {
      window.booruPosts = window.booruPosts.concat(normalizedPosts);
    } else {
      window.booruPosts = normalizedPosts;
      await logNewArtistPostsSinceLastCheckedOut();
    }
    
    // Check if we've loaded all available posts
    if (window.totalResultCount && window.booruPosts.length >= window.totalResultCount) {
      window.hasMoreResults = false;
    }
    
    booruGallery.classList.remove('downloads-gallery');
    const artistSection = document.querySelector('.control-section-artist');
    if (artistSection) artistSection.style.display = 'none';
    const sourceSection = document.querySelector('.control-section-source');
    if (sourceSection) sourceSection.style.display = 'none';
    
    // Update tag suggestions
    updateTagSuggestions(sourceId, normalizedPosts);
    
    renderBooruGallery(normalizedPosts, append);
    
    // Save tab state after loading images
    if (typeof saveCurrentTabState === 'function') {
      saveCurrentTabState(true);
    }
    
    if (booruLoading) booruLoading.style.display = 'none';
    
    if (!append) {
      showToast(`Loaded ${normalizedPosts.length} images from ${sourceConfig.name}`, 'success');
      updateTotalCountDisplay();
    }
    
    debouncedSettingsSave();
  } catch (err) {
    console.error(`${sourceConfig.name} fetch error:`, err);
    if (!append) {
      document.getElementById('load-more-icon')?.remove();
      booruGallery.innerHTML = `<div style="color: var(--text-secondary); min-height: 60px; text-align: center; margin-top: 100px; width: 100%; font-size: 30px;">${err}</div>`;
    }
    if (booruLoading) booruLoading.style.display = 'none';
    const _proxyHint = getProxyDownHint(null, err.message);
    showToast(_proxyHint ? `Failed to load ${sourceConfig.name} images: ${_proxyHint}` : `Failed to load ${sourceConfig.name} images: ` + err.message, 'error');
    throw err;
  }
}

/**
 * Build count URL based on source configuration
 */
function appendUrlParam(url, key, value) {
  if (!url || !key) return url;
  const hasParam = new RegExp(`([?&])${key}=`).test(url);
  if (hasParam) return url;
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
}

function getSourceAuthCredentials(sourceConfig) {
  const sourceUserId = sourceConfig?.auth?.userId || '';
  const sourceApiKey = sourceConfig?.auth?.apiKey || '';

  if (sourceUserId || sourceApiKey) {
    return {
      userId: sourceUserId,
      apiKey: sourceApiKey
    };
  }

  return {
    userId: userIdInput ? userIdInput.value.trim() : '',
    apiKey: apiKeyInput ? apiKeyInput.value.trim() : ''
  };
}

function buildCountUrl(sourceConfig, tags) {
  const { userId, apiKey } = getSourceAuthCredentials(sourceConfig);
  const pageStart = Number.isFinite(sourceConfig.api?.pageStart) ? sourceConfig.api.pageStart : 0;
  
  // Use apiUrl if available, otherwise fall back to baseUrl
  const apiBaseUrl = sourceConfig.apiUrl || sourceConfig.baseUrl;
  const countPath = sourceConfig.api.countBasePath || sourceConfig.api.basePath;
  let url = `${apiBaseUrl}${countPath}`;
  
  // Add json parameter if supported but avoid duplicates when the base path already includes it
  if (sourceConfig.api.jsonSupport && sourceConfig.response.countParser === 'json' && !/([?&])json=/.test(url)) {
    url += `${url.includes('?') ? '&' : '?'}json=1`;
  }
  
  // Add limit=0 and the configured page start offset for count endpoint
  url = appendUrlParam(url, sourceConfig.api.limitParam, 0);
  url = appendUrlParam(url, sourceConfig.api.pageParam, pageStart);
  
  // Add authentication if required
  if (sourceConfig.auth.required) {
    url = appendUrlParam(url, sourceConfig.auth.userIdKey, userId);
    url = appendUrlParam(url, sourceConfig.auth.apiKeyKey, apiKey);
  }
  
  // Add tags if present
  if (tags) {
    url = appendUrlParam(url, sourceConfig.api.tagsParam, tags);
  }
  
  return url;
}

/**
 * Build data URL based on source configuration
 */
function buildDataUrl(sourceConfig, tags, limit, page, sort) {
  const { userId, apiKey } = getSourceAuthCredentials(sourceConfig);
  const pageNumber = Number.isFinite(page) ? page : Number.isFinite(sourceConfig.api?.pageStart) ? sourceConfig.api.pageStart : 0;
  
  // Use apiUrl if available, otherwise fall back to baseUrl
  const apiBaseUrl = sourceConfig.apiUrl || sourceConfig.baseUrl;
  let url = `${apiBaseUrl}${sourceConfig.api.basePath}`;
  
  // Add json parameter if supported but avoid duplicates when the base path already includes it
  if (sourceConfig.api.jsonSupport && !/([?&])json=/.test(url)) {
    url += `${url.includes('?') ? '&' : '?'}json=1`;
  }
  
  // Add limit and page using the configured base offset when needed
  url = appendUrlParam(url, sourceConfig.api.limitParam, limit);
  url = appendUrlParam(url, sourceConfig.api.pageParam, pageNumber);
  
  // Add authentication if required
  if (sourceConfig.auth.required) {
    url = appendUrlParam(url, sourceConfig.auth.userIdKey, userId);
    url = appendUrlParam(url, sourceConfig.auth.apiKeyKey, apiKey);
  }
  
  // Add sort parameter if using separate param method
  if (sort === 'score' && sourceConfig.sort.scoreMethod === 'param' && sourceConfig.sort.paramName) {
    url = appendUrlParam(url, sourceConfig.sort.paramName, 'score');
  }

  // Attempt to get Artist tag if given
  url = appendUrlParam(url, 'fields', 'tag_info');
  
  // Add tags if present
  if (tags) {
    url = appendUrlParam(url, sourceConfig.api.tagsParam, tags);
  }
  
  return url;
}

/**
 * Parse count from response based on config.
 * For any parser type: after the specific extraction attempt, fall back to scanning
 * the entire response string for numbers and returning the largest one.
 */
function parseCount(responseText, sourceConfig) {
  const normalizedText = String(responseText || '').replace(/\s+/g, ' ').trim();
  const isAuthFailure = /(missing authentication|invalid authentication|invalid api key|unauthorized|not logged in|access denied|error.*authentication)/i.test(normalizedText)
    || /<error[^>]*>.*(authentication|unauthorized|access denied|not logged in).*<\/error>/i.test(normalizedText);

  if (isAuthFailure) {
    return null;
  }

  // Helper: extract the largest number from any string
  function largestNumberIn(str) {
    const nums = String(str).match(/\d+/g);
    if (!nums || nums.length === 0) return null;
    return Math.max(...nums.map(n => parseInt(n, 10)));
  }

  try {
    if (sourceConfig.response.countParser === 'xmlDom') {
      // Parse XML using DOMParser
      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(responseText, 'text/xml');
      
      // Parse countPath (e.g., "posts/@count" or "@attributes.count")
      if (sourceConfig.response.countPath) {
        const parts = sourceConfig.response.countPath.split('/');
        let element = xmlDoc;
        
        for (const part of parts) {
          if (part.startsWith('@')) {
            // It's an attribute
            const attrName = part.substring(1);
            if (element.hasAttribute && element.hasAttribute(attrName)) {
              return parseInt(element.getAttribute(attrName));
            }
          } else {
            // It's an element
            element = element.querySelector(part);
            if (!element) break;
          }
        }
      }
    } else if (sourceConfig.response.countParser === 'xmlRegex') {
      // Parse XML using regex
      const countMatch = responseText.match(/<posts\s+count="(\d+)"/);
      if (countMatch && countMatch[1]) {
        return parseInt(countMatch[1]);
      }
    } else if (sourceConfig.response.countParser === 'json') {
      // Parse JSON
      const data = JSON.parse(responseText);
      
      // Navigate countPath (e.g., "@attributes.count")
      if (sourceConfig.response.countPath) {
        const parts = sourceConfig.response.countPath.split('.');
        let value = data;
        
        for (const part of parts) {
          if (value && typeof value === 'object' && part in value) {
            value = value[part];
          } else {
            break;
          }
        }
        
        if (typeof value === 'number' || typeof value === 'string') {
          return parseInt(value);
        }
      }
    }
  } catch (err) {
    console.warn('Failed to parse count with configured parser:', err);
  }

  // Fallback: pull all numbers from the raw response and return the largest
  return largestNumberIn(responseText);
}

/**
 * Resolve a (possibly dot-notation) field path from an object.
 * e.g. resolveField(post, "file.url") === post.file.url
 */
function resolveField(obj, path) {
  if (!path || obj == null) return undefined;
  if (!path.includes('.')) return obj[path];
  return path.split('.').reduce((cur, key) => (cur != null && typeof cur === 'object' ? cur[key] : undefined), obj);
}

function normalizePostId(id) {
  if (id == null) return '';
  const normalized = String(id);
  return normalized.replace(/\.0+$/, '');
}

/**
 * Parse posts from response based on config
 */
function parsePosts(responseText, sourceConfig) {
  try {
    const responseData = JSON.parse(responseText);
    
    if (sourceConfig.response.wrapper && sourceConfig.response.wrapper in responseData) {
      return responseData[sourceConfig.response.wrapper];
    }
    
    // Otherwise return directly if it's an array
    if (Array.isArray(responseData)) {
      return responseData;
    }
    
    // Last resort: check for common wrapper names
    if (responseData.post && Array.isArray(responseData.post)) {
      return responseData.post;
    }
    if (responseData.posts && Array.isArray(responseData.posts)) {
      return responseData.posts;
    }
    
    return [];
  } catch (jsonErr) {
    console.error('Error parsing response from server - Maybe try updating cookies for the source or disable any active proxies', 'error')
    showToast('Error parsing response from server - Maybe try updating cookies for the source or disable any active proxies', 'error');
    return [];
  }
}

/**
 * Normalize posts using source configuration field mappings
 */
function normalizePosts(posts, sourceConfig) {
  return posts.map(post => {
    // Parse tags
    const tagsField = sourceConfig.fields.tags;
    let tags = [];

    const rawTagInfo = post.tag_info;
    const tagInfoEntries = Array.isArray(rawTagInfo)
      ? rawTagInfo
      : rawTagInfo && typeof rawTagInfo === 'object'
        ? Object.entries(rawTagInfo).map(([tag, info]) => ({ ...info, tag }))
        : [];
    let artists = tagInfoEntries.filter(item => item.type === "artist").map(item => item.tag);
    if (artists.length === 0) artists = ['?'];
    if (artists.length > 0 && artists[0] === '?') {
      const artistRaw = resolveField(post, sourceConfig.fields.artistTag);
      if (Array.isArray(artistRaw)) {
        artists = artistRaw.length > 0 ? artistRaw : ['?'];
      } else if (typeof artistRaw === 'string' && artistRaw) {
        artists = artistRaw.split(' ').filter(t => t.length > 0);
      }
    }

    const tagsRaw = resolveField(post, tagsField);
    if (typeof tagsRaw === 'string') {
      tags = tagsRaw.split(' ').filter(t => t.length > 0);

      if (sourceConfig.fields.tagsFilter) {
        const filterRegex = new RegExp(sourceConfig.fields.tagsFilter, 'g');
        tags = tags.filter(t => t !== '+' && !filterRegex.test(t));
      }

      // Decode HTML entities
      tags = tags.map(decodeHtmlEntities);
    } else if (tagsRaw && typeof tagsRaw === 'object') {
      // e621-style: object of tag-category arrays e.g. {general:[...], artist:[...], species:[...]}
      tags = Object.values(tagsRaw).flat().filter(t => typeof t === 'string' && t.length > 0);
    }
    
    // Parse created date
    let createdAt = null;
    const createdField = sourceConfig.fields.createdAt;
    
    const createdVal = resolveField(post, createdField);
    if (createdVal) {
      if (sourceConfig.fields.dateType === 'timestamp') {
        // Unix timestamp (seconds)
        createdAt = createdVal * 1000;
      } else if (sourceConfig.fields.dateType === 'dateString') {
        // Date string
        createdAt = new Date(createdVal).getTime();
      }
    }

    // Extract width/height from configured fields or post directly
    const widthField = sourceConfig.fields.width;
    const heightField = sourceConfig.fields.height;
    let widthVal = widthField ? resolveField(post, widthField) : post.width;
    let heightVal = heightField ? resolveField(post, heightField) : post.height;
    if (widthVal != null) widthVal = parseFloat(widthVal);
    if (heightVal != null) heightVal = parseFloat(heightVal);
    
    // Helper function to parse URL templates
    const parseUrlTemplate = (template) => {
      if (!template) return null;
      
      // Replace all {placeholder} patterns with actual values from post
      return template.replace(/\{([^}]+)\}/g, (match, placeholder) => {
        // Handle .noext suffix to strip file extension
        if (placeholder.endsWith('.noext')) {
          const fieldName = placeholder.slice(0, -6); // Remove '.noext'
          const value = post[fieldName];
          if (!value) return match;
          // Strip extension (everything after last dot)
          const lastDotIndex = value.lastIndexOf('.');
          return lastDotIndex > 0 ? value.substring(0, lastDotIndex) : value;
        }
        
        // Normal placeholder - just return the field value
        return post[placeholder] !== undefined ? post[placeholder] : match;
      });
    };
    
    // Helper function to construct full URL
    const constructUrl = (urlOrFilename, urlType = 'image') => {
      // If source uses URL templates, parse the appropriate template
      if (sourceConfig.fields.useUrlTemplates) {
        let template;
        if (urlType === 'image' && sourceConfig.fields.imageUrlTemplate) {
          template = sourceConfig.fields.imageUrlTemplate;
        } else if (urlType === 'sample' && sourceConfig.fields.sampleUrlTemplate) {
          template = sourceConfig.fields.sampleUrlTemplate;
        } else if (urlType === 'thumbnail' && sourceConfig.fields.thumbnailUrlTemplate) {
          template = sourceConfig.fields.thumbnailUrlTemplate;
        }
        
        if (template) {
          return parseUrlTemplate(template);
        }
      }
      
      // Early return if no URL provided and not using templates
      if (!urlOrFilename) return urlOrFilename;
      
      // If source returns partial URLs (just filenames), prepend the URL prefix
      if (sourceConfig.fields.partialUrls && sourceConfig.fields.urlPrefix) {
        // Check if it's already a full URL (starts with http:// or https://)
        if (!urlOrFilename.startsWith('http://') && !urlOrFilename.startsWith('https://')) {
          // Ensure urlPrefix ends with / and filename doesn't start with /
          const prefix = sourceConfig.fields.urlPrefix.endsWith('/') 
            ? sourceConfig.fields.urlPrefix 
            : sourceConfig.fields.urlPrefix + '/';
          const filename = urlOrFilename.startsWith('/') ? urlOrFilename.slice(1) : urlOrFilename;
          return prefix + filename;
        }
      }
      
      return urlOrFilename;
    };

    // Build tag_info from metaTagFields with keyPath or use existing tag_info
    let tagInfo = tagInfoEntries;
    
    if (sourceConfig.fields.metaTagFields && sourceConfig.fields.metaTagFields.length > 0) {
      // Check if any metaTagFields have keyPath specified
      const fieldsWithKeyPath = sourceConfig.fields.metaTagFields.filter(f => f.keyPath && f.keyPath.trim());
      
      if (fieldsWithKeyPath.length > 0) {
        // Build tag_info from nested paths
        tagInfo = [];
        for (const field of fieldsWithKeyPath) {
          const tagsAtPath = resolveField(post, field.keyPath);
          if (tagsAtPath) {
            let extractedTags = [];
            if (typeof tagsAtPath === 'string') {
              extractedTags = [tagsAtPath];
            } else if (Array.isArray(tagsAtPath)) {
              extractedTags = tagsAtPath;
            }
            
            for (const tag of extractedTags) {
              if (tag && typeof tag === 'string') {
                tagInfo.push({ type: field.type, tag: tag });
              }
            }
          }
        }
      }
    }

    return {
      id: normalizePostId(post.id),
      imageUrl: constructUrl(resolveField(post, sourceConfig.fields.imageUrl), 'image'),  // Full quality
      thumbnailUrl: constructUrl(resolveField(post, sourceConfig.fields.previewUrl) || resolveField(post, sourceConfig.fields.sampleUrl) || resolveField(post, sourceConfig.fields.imageUrl), 'thumbnail'),
      sampleUrl: constructUrl(resolveField(post, sourceConfig.fields.sampleUrl), 'sample'),  // Medium quality
      tags: tags,
      artists: artists,
      score: sourceConfig.fields.score ? (resolveField(post, sourceConfig.fields.score) || 0) : (post.score || 0),
      rating: post.rating,
      source: sourceConfig.id,
      width: widthVal,
      height: heightVal,
      aspectRatio: widthVal && heightVal ? heightVal / widthVal : (post.width && post.height ? post.height / post.width : 1),
      createdAt: createdAt,
      tag_info: tagInfo
    };
  });
}

function restoreHighQualityGalleryImages() {
  const gallery = document.getElementById('booru-gallery');
  if (!gallery) return;
  gallery.querySelectorAll('.booru-image-item img[data-high-quality-loaded="true"][data-high-quality-url]').forEach(img => {
    const highQualityUrl = img.dataset.highQualityUrl;
    if (!highQualityUrl) return;
    if (img.src !== highQualityUrl) {
      img.src = highQualityUrl;
    }
    if (!img.dataset.currentQualityUrl) {
      img.dataset.currentQualityUrl = highQualityUrl;
    }
    // --- Update tab cache with new quality ---
    try {
      const postId = img.closest('.booru-image-item')?.dataset.postId;
      const postSource = img.closest('.booru-image-item')?.dataset.postSource;
      if (window.booruTabs && window.activeTabId) {
        const tab = window.booruTabs.find(t => t.id === window.activeTabId);
        if (tab && Array.isArray(tab.booruPosts)) {
          const post = tab.booruPosts.find(p => String(p.id) === String(postId) && String(p.source) === String(postSource));
          if (post) {
            post.imageUrl = img.src;
            post.currentQualityUrl = img.src;
          }
        }
      }
    } catch (e) { /* ignore */ }
  });
}

// Update the total count display
function updateTotalCountDisplay() {
  if (!booruTotalCount) return;
  
  if (totalResultCount !== null) {
    const containsPlusSign = totalResultCount.toString().includes('+');
    const totalCountIsString = typeof totalResultCount === 'string';
    // totalcount is either a number or a string with a plus sign (e.g., "100+")
    const totalCount = totalCountIsString ? Number(totalResultCount.replace('+', '')).toLocaleString('de-DE') + (containsPlusSign ? '+' : '') : totalResultCount.toLocaleString('de-DE') + (containsPlusSign ? '+' : '');
    const displayText = `${booruSourceSelect.value.charAt(0).toUpperCase() + booruSourceSelect.value.slice(1)} <b>${totalCount} found</b>`;
    booruTotalCount.innerHTML = displayText;
    booruTotalCount.style.display = 'block';
    saveTotalCount(); // Save to localStorage
  } else {
    const displayText = `${booruSourceSelect.value.charAt(0).toUpperCase() + booruSourceSelect.value.slice(1)} <b>? found</b>`;
    booruTotalCount.innerHTML = displayText;
    booruTotalCount.style.display = 'block';
  }
}

// Wait for all images currently in the gallery to load and extract aspect ratios
function waitForGalleryImagesToLoad() {
  return new Promise((resolve) => {
    const gallery = document.getElementById('booru-gallery');
    if (!gallery) {
      resolve();
      return;
    }
    
    const images = gallery.querySelectorAll('img');
    if (images.length === 0) {
      resolve();
      return;
    }
    
    let loadedCount = 0;
    let errorCount = 0;
    
    const checkComplete = () => {
      if (loadedCount + errorCount >= images.length) {
        // Small delay to let load event handlers finish updating aspect ratios
        setTimeout(() => {
          resolve();
        }, 100);
      }
    };
    
    images.forEach((img) => {
      if (img.complete) {
        // Already loaded or errored
        if (img.naturalWidth > 0) {
          loadedCount++;
        } else {
          errorCount++;
        }
      } else {
        // Not yet loaded, add listeners
        img.addEventListener('load', () => {
          loadedCount++;
          checkComplete();
        }, { once: true });
        
        img.addEventListener('error', () => {
          errorCount++;
          checkComplete();
        }, { once: true });
      }
    });
    
    // Check if all were already complete
    checkComplete();
    
    // Safety timeout - don't wait more than 30 seconds
    setTimeout(() => {
      resolve();
    }, 30000);
  });
}

// Render booru gallery using Justified Gallery
function renderBooruGallery(posts, append = true, addSeparators = true) {
  
  // Expose globally for use in other scripts
  window.renderBooruGallery = renderBooruGallery;

  if (!booruGallery) {
    console.warn('[RENDER BOORU GALLERY] Gallery element not found, early return');
    return;
  }

  // CAPTURE CURRENT VIEW STATE AT START OF FUNCTION
  // This prevents rendering if user switches tabs while rendering is in progress
  const capturedState = {
    isViewingHomepage: window.isViewingHomepage,
    isViewingDownloadsGallery: window.isViewingDownloadsGallery,
    isViewingScroller: window.isViewingScroller,
    activeTabId: typeof activeTabId !== 'undefined' ? activeTabId : null
  };
  
  // Helper function to check if state has changed
  const hasStateChanged = () => {
    return capturedState.isViewingHomepage !== window.isViewingHomepage ||
           capturedState.isViewingDownloadsGallery !== window.isViewingDownloadsGallery ||
           capturedState.isViewingScroller !== window.isViewingScroller ||
           capturedState.activeTabId !== (typeof activeTabId !== 'undefined' ? activeTabId : null);
  };
  
  // Early exit if state changed (user switched tabs before we even started)
  if (hasStateChanged()) {
    console.warn('[RENDER BOORU GALLERY] View state changed before rendering, aborting render');
    return;
  }

  // Update the active tab's name to reflect the current search when starting a fresh render
  if (!append && typeof updateTabName === 'function' && typeof activeTabId !== 'undefined' && activeTabId) {
    const searchVal = searchFilterInput ? searchFilterInput.value.trim() : '';
    const newTabName = searchVal || 'New Tab';
    updateTabName(activeTabId, newTabName);
  }

  document.querySelector('.booru-end-message')?.remove();

  booruGallery = document.getElementById('booru-gallery'); // Refresh reference in case it was replaced
  
  const isDownloadsGallery = booruGallery.classList.contains('downloads-gallery');
  
  // Destroy existing Justified Gallery instance if replacing content
  if (!append && typeof $.fn.justifiedGallery !== 'undefined') {
    // Unbind all event handlers from images before destroying to prevent context errors
    $(booruGallery).find('img').off('load error');
    $(booruGallery).justifiedGallery('destroy');
    
    // Clean up old DOM elements to prevent memory leaks
    if (typeof cleanupGallery !== 'undefined') {
      cleanupGallery(booruGallery);
    } else {
      booruGallery.innerHTML = '';
      document.getElementById('load-more-icon')?.remove();
    }

    if (isDownloadsGallery) {
      // Only render sidebar on initial gallery load, not on every search
      // The sidebar persists and doesn't need to be recreated during searches
      if (!document.getElementById('downloads-sidebar')) {
        renderDownloadsSidebar();
      }
      updateArtistFilter();
      updateSourceFilter();
    }
  }

  // Get current image size from slider
  currentImageSize = parseInt(imageSizeSlider.value, 10);
  
  // Limit window.booruPosts to prevent unbounded growth (keep last 1000 posts)
  if (window.booruPosts && window.booruPosts.length > 1000 && typeof limitArraySize !== 'undefined') {
    window.booruPosts = limitArraySize(window.booruPosts, 1000);
  }
  
  // For scraper sources on first load: add to DOM then wait for images to load before gallery init
  const isScraperLoad = posts.length > 0 && posts[0]._scraperDetailsLoaded !== undefined;
  
  if (isScraperLoad && !append) {
    renderGalleryDOM();
    
    // Wait for all images in gallery to load their aspect ratios
    waitForGalleryImagesToLoad().then(() => {
      // CHECK STATE BEFORE INITIALIZING GALLERY
      if (hasStateChanged()) {
        console.warn('[RENDER BOORU GALLERY] View state changed during async image load, aborting gallery init');
        return;
      }
      initializeGallery();
    });
  } else if (isScraperLoad && append) {
    renderGalleryDOM();
    
    // Wait for newly appended images to load their aspect ratios
    waitForGalleryImagesToLoad().then(() => {
      // CHECK STATE BEFORE REFRESHING GALLERY
      if (hasStateChanged()) {
        console.warn('[RENDER BOORU GALLERY] View state changed during async image load, aborting gallery refresh');
        return;
      }
      // Refresh gallery with new items
      $(booruGallery).justifiedGallery('norewindItems');
      
      // CRITICAL: Start batch loading thumbnails for newly appended images
      // Without this, appended items won't have src set and won't display
      startBatchThumbnailLoading();
    });
  } else {
    // CHECK STATE BEFORE RENDERING DOM
    if (hasStateChanged()) {
      console.warn('[RENDER BOORU GALLERY] View state changed before DOM render, aborting');
      return;
    }
    
    renderGalleryDOM();
    initializeGallery();
  }
  
  function initializeGallery() {
    const firstFewAspectRatios = Array.from(booruGallery.querySelectorAll('.booru-image-item')).slice(0, 3).map(el => el.dataset.aspectRatio);
    
    $(booruGallery).justifiedGallery({
      rowHeight: currentImageSize || 250,
      maxRowHeight: false, // Allow natural height variation
      margins: getGalleryMargins(),
      lastRow: 'nojustify',
      captions: false,
      waitThumbnailsLoad: false,
      border: 0
    });
    restoreHighQualityGalleryImages();
    $(booruGallery).one('jg.complete', restoreHighQualityGalleryImages);
    
    // Start batch loading thumbnails (10 at a time)
    startBatchThumbnailLoading();
  }
  
  // Batch load thumbnails in groups of 10 to avoid overwhelming the browser
  function startBatchThumbnailLoading(batchSize = 10, batchDelay = 100) {
    const images = Array.from(booruGallery.querySelectorAll('.booru-image-item img'));
    let currentBatchIndex = 0;
    
    function loadNextBatch() {
      const batch = images.slice(currentBatchIndex, currentBatchIndex + batchSize);
      
      if (batch.length === 0) {
        // All images loaded
        return;
      }
      
      // Set src for images in this batch
      batch.forEach((img) => {
        if (!img.src && img.dataset.thumbnailToLoad) {
          img.src = img.dataset.thumbnailToLoad;
        }
      });
      
      currentBatchIndex += batchSize;
      
      // Schedule next batch
      if (currentBatchIndex < images.length) {
        setTimeout(loadNextBatch, batchDelay);
      }
    }
    
    // Start the first batch
    loadNextBatch();
  }
  
  function renderGalleryDOM() {
    // CHECK STATE BEFORE STARTING DOM OPERATIONS
    if (hasStateChanged()) {
      console.warn('[RENDER BOORU GALLERY] View state changed, skipping DOM render');
      return;
    }
    
    // Create image elements with data-index for fast counter lookup
    let startIndex = 0;
    if (append && booruGallery.children.length > 0) {
      const all = booruGallery.querySelectorAll('.booru-image-item img[data-index]');
      startIndex = all.length;
    }
    let lastArtist = null;

    if (!isDownloadsGallery) {
      const artistSection = document.querySelector('.control-section-artist');
      if (artistSection)
        artistSection.style.display = 'none';
    }
    
    let processedCount = 0;
    posts.forEach((post, i) => {
          if (post?.imageUrl === undefined) {
        return; // Skip posts without imageUrl
      }
      
      processedCount++;

      if (lastArtist == null && window.downloadsPaginationIndex == parseInt(document.getElementById('booru-limit-input')?.value) && post.artist && addSeparators) {
        const seperator = document.createElement('div');
        seperator.className = 'artist-separator';
        seperator.innerHTML = `<h2>${post.artist}</h2>`;
        galleryWrapper.prepend(seperator);
      }

      if (isDownloadsGallery && post.artist !== lastArtist && lastArtist !== null && addSeparators) {
        $(booruGallery).justifiedGallery({
          rowHeight: currentImageSize || 250,
          maxRowHeight: false, // Allow natural height variation
          margins: getGalleryMargins(),
          lastRow: 'nojustify',
          captions: false,
          waitThumbnailsLoad: false,
          border: 0
        });
        const galleryWrapper = document.getElementById('gallery-wrapper');
        if (galleryWrapper) {
          const newGallery = document.createElement('div');
          newGallery.className = 'booru-gallery downloads-gallery justified-gallery';
          const seperator = document.createElement('div');
          seperator.className = 'artist-separator';
          seperator.innerHTML = `<h2>${post.artist}</h2>`;
          galleryWrapper.appendChild(seperator);
          galleryWrapper.appendChild(newGallery);
          booruGallery.id = ''; // Clear old gallery ID to prevent conflicts
          newGallery.id = 'booru-gallery'; // Assign ID to new gallery
          booruGallery = newGallery;
        }
      } else {
        //console.log(isDownloadsGallery, post.artist, lastArtist, addSeparators);
      }

      const imageElement = createBooruImageElement({ ...post, dataIndex: startIndex + i + 1 }, null, null, Boolean(post.isNewArtistPost));
      booruGallery.appendChild(imageElement);
      lastArtist = post.artist;
      let visibilityDelay = 1000 * ((1 - Math.exp(-0.05 * i)) * 3);
      setTimeout(() => {
        if (imageElement) imageElement.classList.add('visible', 'jg-entry-visible');
      }, visibilityDelay);
      
    });

    // FINAL STATE CHECK BEFORE FINALIZING RENDER
    if (hasStateChanged()) {
      console.warn('[RENDER BOORU GALLERY] View state changed after post rendering, skipping finalization');
      return;
    }

    // Only manage load-more-icon on fresh renders (not append operations)
    // During pagination, the scroll/wheel handlers manage the icon lifecycle
    if (!append) {
      if (window.hasMoreResults) {
        const gallery = document.getElementById('gallery-wrapper');
        if (gallery) {
          if (document.getElementById('load-more-icon') == null) {
            const loadMore = document.createElement('div');
            loadMore.id = 'load-more-icon';
            loadMore.innerHTML = '<i class="fa-solid fa-ellipsis" style="color: var(--text-secondary); font-size: 30px;"></i>';
            loadMore.style.cssText = 'display: flex; opacity: 0; justify-content: center; align-items: center; padding: 20px;';
            gallery.appendChild(loadMore);
          }
        }
      } else {
        document.getElementById('load-more-icon')?.remove();
      }
      
      setTimeout(() => {
        const loadIcon = document.getElementById('load-more-icon');
        if (loadIcon) loadIcon.style.opacity = '1';
      }, 1000 * (1 - Math.exp(-0.05 * posts.length)));
    }
    
    // Gallery initialization is now handled by initializeGallery() function above
    // This delay allows load events to extract aspect ratios before gallery renders
    
    // No post-layout separator logic needed; separators are now real gallery items.
    
    // Start background scraping of post details for all scraper posts
    if (!isDownloadsGallery) {
      // startBackgroundScraperDetailFetching(posts);
    }

    // Add end-of-results message if no more content available
    if (!window.hasMoreResults && booruPosts.length > 0) {
      const endMessage = document.createElement('div');
      endMessage.className = 'booru-end-message';
      endMessage.style.cssText = 'text-align: center; padding: 30px; color: var(--text-secondary); font-size: 14px; border-top: 1px solid var(--border); margin-top: 20px;';
      endMessage.innerHTML = `<p>loaded <b>${totalResultCount ?? 0}</b></p> <p><i class="fa-solid fa-xmark"></i> No more results available</p><br><h1>Recommended Tags</h1> <div class="booru-end-tags" id="booru-end-tags"></div>`;
      const existingEndMessage = booruContent.querySelector('.booru-end-message');
      if (existingEndMessage) existingEndMessage.remove();
      booruContent.appendChild(endMessage);
      fillBooruEndTags();
    }

  } // End of renderGalleryDOM function

}

// function createBooruImageElement(post, maxHeight = null, imageWidth = null) {

//   // Use <div> instead of <a> to prevent browser navigation on middle mouse
//   const link = document.createElement('div');
//   link.className = 'booru-image-item';
//   link.dataset.score = post.score || 0;
//   link.dataset.tags = post.tags ? post.tags.join(' ') : '';
//   link.dataset.artist = Array.isArray(post.artist) ? post.artist.join(', ') : (post.artist || (post.artists ? post.artists.join(', ') : 'Unknown'));
//   link.dataset.postId = normalizePostId(post.id);
//   link.dataset.postSource = post.source;
//   const aspectRatio = post.aspectRatio || 1;
//   link.dataset.aspectRatio = aspectRatio;
//   // For legacy/local posts, ensure preview works by setting correct data attributes
//   // If imageUrl is a relative path, set both imageUrl and thumbnailUrl to the same value if needed
//   if (post.source === 'legacy' && post.imageUrl && post.imageUrl.startsWith('/')) {
//     post.thumbnailUrl = post.thumbnailUrl || post.imageUrl;
//   }
//   // If post.dataIndex is present, assign it to the image later
//   const dataIndex = post.dataIndex;
  
//   const loader = document.createElement('i');
//   loader.className = 'fas fa-circle-notch fa-spin image-loader';
//   link.appendChild(loader);
  
//   // Check if URL is a video
//   const url = post?.imageUrl?.toLowerCase() || 'Unknown';
//   const isVideo = url.endsWith('.mp4') || url.endsWith('.webm') || url.endsWith('.mov') || 
//                   url.includes('.mp4?') || url.includes('.webm?') || url.includes('.mov?');
//   const isGif = url.endsWith('.gif') || url.includes('.gif?');
  
//   // Add file type class for colored border
//   if (isVideo) {
//     link.classList.add('file-type-video');
//   } else if (isGif) {
//     link.classList.add('file-type-gif');
//     //post.thumbnailUrl = post.imageUrl; // For GIFs, use full URL as thumbnail to preserve animation
//   } else {
//     link.classList.add('file-type-image');
//   }
  
//   let mediaElement;

//   // Only apply gallery quality toggle to images, not videos
//   const useHighQuality = (!isVideo && typeof showHighQualityGallery !== 'undefined') ? showHighQualityGallery : false;

//   if (isVideo) {
//     // Check if thumbnail is also a video (common for downloads) or an actual image thumbnail (common for booru)
//     const thumbnailUrl = useHighQuality ? post.imageUrl : (post.thumbnailUrl || post.imageUrl);

//     // Thumbnail is an image - use img element (for booru gallery)
//     mediaElement = document.createElement('img');
//     mediaElement.alt = post.title || 'Video';
//     mediaElement.dataset.isVideo = 'true';
    
//     const width = 400;
//     const height = Math.round(width * aspectRatio);
//     mediaElement.setAttribute('width', width);
//     mediaElement.setAttribute('height', height);
//     mediaElement.style.opacity = '0';
    
//     mediaElement.dataset.imageUrl = post.imageUrl;
//     mediaElement.dataset.thumbnailUrl = post.thumbnailUrl;
//     mediaElement.dataset.tags = post.tags.join(' ');
//     mediaElement.dataset.author = Array.isArray(post.artist) ? post.artist.join(', ') : (post.artist || post.author || 'Unknown');
//     mediaElement.dataset.title = post.title || '';
//     mediaElement.dataset.createdAt = post.createdAt || '';

//     if (typeof dataIndex !== 'undefined') {
//       mediaElement.setAttribute('data-index', dataIndex);
//     }

//     mediaElement.addEventListener('load', () => {
//       mediaElement.style.opacity = '1';
//       mediaElement.classList.add('loaded');
//       loader.style.display = 'none';
//     }, { once: true });
    
//     mediaElement.addEventListener('error', () => {
//       mediaElement.src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="%23252a3a"/><text x="50%" y="50%" text-anchor="middle" fill="%23a0a0a0" font-size="16">Video</text></svg>';
//       mediaElement.style.opacity = '1';
//       mediaElement.classList.add('loaded');
//       loader.style.display = 'none';
//     }, { once: true });
    
//     mediaElement.loading = 'lazy';
//     const currentTabId = typeof activeTabId !== 'undefined' ? activeTabId : null;
//     const resolvedThumbnailUrl = getImageUrl(thumbnailUrl);
//     mediaElement.dataset.resolvedThumbnailUrl = resolvedThumbnailUrl;
//     const isVideoSource = thumbnailUrl.toLowerCase().endsWith('.mp4') || thumbnailUrl.toLowerCase().endsWith('.webm') || thumbnailUrl.toLowerCase().endsWith('.mov');
//     const cacheKey = isVideoSource ? `video-thumbnail:${thumbnailUrl}` : resolvedThumbnailUrl;
//     const cachedThumbnailUrl = currentTabId && !cacheKey.includes('?url=Unknown') ? getCachedThumbnailUrl(currentTabId, cacheKey) : null;
//     const backendThumbnailUrl = isVideoSource && resolvedThumbnailUrl ? `http://localhost:3001/video-thumbnail?url=${encodeURIComponent(resolvedThumbnailUrl)}` : null;

//     if (cachedThumbnailUrl) {
//       mediaElement.src = cachedThumbnailUrl;
//     } else if (isVideoSource) {
//       if (backendThumbnailUrl) {
//         mediaElement.src = backendThumbnailUrl;
//         mediaElement.addEventListener('load', () => {
//           if (currentTabId && cacheKey && !cacheKey.includes('?url=Unknown') && !getCachedThumbnailUrl(currentTabId, cacheKey)) {
//             cacheThumbnailBlobForTab(currentTabId, backendThumbnailUrl, cacheKey).catch(() => {});
//           }
//         }, { once: true });
//       } else {
//         console.warn('No valid thumbnail URL for video post:', post);
//         mediaElement.src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="%23252a3a"/><text x="50%" y="50%" text-anchor="middle" fill="%23a0a0a0" font-size="16">Video</text></svg>';
//       }
//     } else {
//       mediaElement.src = resolvedThumbnailUrl;
//       mediaElement.addEventListener('load', () => {
//         if (currentTabId && cacheKey && !cacheKey.includes('?url=Unknown') && !getCachedThumbnailUrl(currentTabId, cacheKey)) {
//           cacheThumbnailBlobForTab(currentTabId, resolvedThumbnailUrl, cacheKey).catch(() => {});
//         }
//       }, { once: true });
//     }
    
//   } else {
//     // Create image element
//     mediaElement = document.createElement('img');
//     mediaElement.alt = post.title || post.tags.slice(0, 5).join(' ');
    
//     // Set explicit dimensions for Justified Gallery to layout before image loads
//     const width = 400;
//     const height = Math.round(width * aspectRatio);
//     mediaElement.setAttribute('width', width);
//     mediaElement.setAttribute('height', height);
    
//     mediaElement.style.width = '100%';
//     mediaElement.style.height = '100%';
//     mediaElement.style.objectFit = 'cover';
//     mediaElement.style.opacity = '0'; // Start hidden, show on load
//     mediaElement.dataset.aspectRatio = aspectRatio;
//     mediaElement.dataset.imageUrl = post.imageUrl;  // Store full quality URL for preview/download
//     mediaElement.dataset.thumbnailUrl = post.thumbnailUrl;  // Store thumbnail URL
//     if (post.sampleUrl) {
//       mediaElement.dataset.sampleUrl = post.sampleUrl;  // Store sample/medium quality URL if available
//     }
//     mediaElement.dataset.tags = post.tags.join(' ');
//     mediaElement.dataset.author = Array.isArray(post.artist) ? post.artist.join(', ') : (post.artist || post.author || 'Unknown');
//     mediaElement.dataset.title = post.title || '';
//     mediaElement.dataset.createdAt = post.createdAt || '';

//     if (post.sampleUrl) {
//       mediaElement.dataset.sampleUrl = post.sampleUrl;  // Store sample/medium quality URL if available
//     }
//     if (url.endsWith('.gif') || url.includes('.gif?')) {
//       mediaElement.dataset.isGif = 'true';
//     }
//     if (typeof dataIndex !== 'undefined') {
//       mediaElement.setAttribute('data-index', dataIndex);
//     }
    
//     mediaElement.addEventListener('load', async () => {
//       mediaElement.style.opacity = '1'; // Fade in on load
//       mediaElement.classList.add('loaded');
//       loader.style.display = 'none';
      
//       // Cache thumbnail after successful load (avoid duplicate fetch before load)
//       const currentTabId = typeof activeTabId !== 'undefined' ? activeTabId : null;
//       const resolvedThumbnailUrl = mediaElement.dataset.resolvedThumbnailUrl;
//       const isVideoSource = resolvedThumbnailUrl && (resolvedThumbnailUrl.endsWith('.mp4') || resolvedThumbnailUrl.endsWith('.webm') || resolvedThumbnailUrl.endsWith('.mov'));
//       const cacheKey = isVideoSource ? `video-thumbnail:${resolvedThumbnailUrl}` : resolvedThumbnailUrl;
//       if (currentTabId && cacheKey && !cacheKey.includes('?url=Unknown') && !getCachedThumbnailUrl(currentTabId, cacheKey)) {
//         cacheThumbnailBlobForTab(currentTabId, resolvedThumbnailUrl, cacheKey).catch(() => {});
//       }

//       // Check if mouse position is within image boundaries and show preview
//       if (!previewFrozen && typeof showPreviewForElement === 'function') {
//         const rect = mediaElement.getBoundingClientRect();
//         const isHovering = lastMouseX >= rect.left && lastMouseX <= rect.right &&
//                           lastMouseY >= rect.top && lastMouseY <= rect.bottom;
//         if (isHovering) {
//           if (typeof lastHoveredElement !== 'undefined') {
//             window.booruLastHoveredElement = mediaElement;
//           }
//           showPreviewForElement(mediaElement);
//         }
//       }
//     }, { once: true });
    
//     mediaElement.addEventListener('error', (e) => {
//       loader.style.display = 'none';
//       mediaElement.style.display = 'none';
//       const errorDiv = document.createElement('div');
//       errorDiv.style.cssText = `
//         width: 100%;
//         height: 100%;
//         display: flex;
//         align-items: center;
//         justify-content: center;
//         background: var(--bg-darkest);
//         color: var(--text-secondary);
//         font-size: 12px;
//         text-align: center;
//         padding: 10px;
//       `;
//       errorDiv.innerHTML = '<i class="fas fa-exclamation-triangle errorDivIcon"></i>Failed to load';
//       link.appendChild(errorDiv);
//     }, { once: true });
    
//     mediaElement.decoding = 'async';
//     mediaElement.loading = 'lazy';
//     const resolvedThumbnailUrl = getImageUrl(useHighQuality ? url : (post.thumbnailUrl || url));
//     mediaElement.dataset.resolvedThumbnailUrl = resolvedThumbnailUrl;
//     const currentTabId = typeof activeTabId !== 'undefined' ? activeTabId : null;
//     const isVideoSource = resolvedThumbnailUrl.endsWith('.mp4') || resolvedThumbnailUrl.endsWith('.webm') || resolvedThumbnailUrl.endsWith('.mov');
//     const cacheKey = isVideoSource ? `video-thumbnail:${resolvedThumbnailUrl}` : resolvedThumbnailUrl;
//     const cachedThumbnailUrl = currentTabId && cacheKey && !cacheKey.includes('?url=Unknown') ? getCachedThumbnailUrl(currentTabId, cacheKey) : null;
//     if (cachedThumbnailUrl) {
//       mediaElement.src = cachedThumbnailUrl;
//     } else if (isVideoSource) {
//       const backendThumbnailUrl = `http://localhost:3001/video-thumbnail?url=${encodeURIComponent(resolvedThumbnailUrl)}`;
//       mediaElement.src = backendThumbnailUrl;
//       if (currentTabId && cacheKey && !cacheKey.includes('?url=Unknown') && !getCachedThumbnailUrl(currentTabId, cacheKey)) {
//         cacheThumbnailBlobForTab(currentTabId, backendThumbnailUrl, cacheKey).catch(() => {});
//       }
//     } else {
//       mediaElement.src = cachedThumbnailUrl || resolvedThumbnailUrl;
//     }
//   }
  
//   link.appendChild(mediaElement);
  
//   link.addEventListener('click', (e) => { 
//     openBooruLightbox(post.imageUrl);
//   });
  
//   link.addEventListener('mousedown', (e) => {
//     if (e.button === 1) {
//       // Only trigger download, do not open URL
//       e.preventDefault();
//       e.stopPropagation();
//       if (downloadBtn)
//         downloadBtn.click();
//       return false;
//     }
//   });
  
//   // Add download button
//   let downloadBtn = document.createElement('button');
//   downloadBtn.className = 'booru-download-btn';
//   downloadBtn.innerHTML = '<i class="fas fa-download"></i>';
//   downloadBtn.title = 'Download';
  
//   // Add progress bar (hidden by default)
//   const progressContainer = document.createElement('div');
//   progressContainer.className = 'booru-download-progress';
//   progressContainer.style.display = 'none';
//   const progressBar = document.createElement('div');
//   progressBar.className = 'booru-download-progress-bar';
//   progressBar.style.width = '0%';
//   progressContainer.appendChild(progressBar);
  
//   // Store download state
//   link.dataset.downloaded = 'false';
  
//   // Store hover handlers for removal later
//   let hoverHandlers = null;
  
//   // Check if this image is already downloaded (exclude videos)
//   if (window.downloadFolder) {
//     const filename = getFilenameFromUrl(post.imageUrl, post.id);
//     fetch('http://localhost:3001/check-downloaded-images', {
//       method: 'POST',
//       headers: { 'Content-Type': 'application/json' },
//       body: JSON.stringify({ filenames: [filename] })
//     })
//     .then(res => res.json())
//     .then(data => {
//       if (data.downloaded && data.downloaded[filename]) {
//         const localUrl = `http://localhost:3001/serve-local-file/${encodeURIComponent(filename)}`;
//         link.dataset.downloaded = 'true';
//         downloadBtn.innerHTML = '<i class="fas fa-check"></i>';
//         downloadBtn.classList.add('downloaded');
//         downloadBtn.title = 'Delete';

//         if (!isVideo) {
//           if (mediaElement) {
//             mediaElement.dataset.highQualityLoaded = 'true';
//             if (mediaElement.src !== localUrl) {
//               mediaElement.src = localUrl;
//             }
//           }

//           const previewImg = booruPreviewMediaContainer.querySelector('img');
//           if (previewImg && previewImg.dataset.postId === link.dataset.postId && previewImg.dataset.postSource === link.dataset.postSource) {
//             previewImg.src = localUrl;
//           }
//         }

//         // Add hover handlers to swap between check and X icons
//         const mouseEnterHandler = () => {
//           downloadBtn.innerHTML = '<i class="fas fa-times"></i>';
//         };
//         const mouseLeaveHandler = () => {
//           downloadBtn.innerHTML = '<i class="fas fa-check"></i>';
//         };
//         hoverHandlers = { mouseEnterHandler, mouseLeaveHandler };

//         downloadBtn.addEventListener('mouseenter', mouseEnterHandler);
//         downloadBtn.addEventListener('mouseleave', mouseLeaveHandler);
//       }
//     })
//     .catch(err => {
//       console.error('Failed to check download status:', err);
//       showToast('Error checking download status: ' + (err.message || err), 'error');
//     });
//   }
  
//   downloadBtn.addEventListener('click', async (e) => {
//     e.preventDefault();
//     e.stopPropagation();
//     // Prevent navigation
//     if (e.button === 1) return false;

//     const isDownloaded = link.dataset.downloaded === 'true';
//     if (isDownloaded) {
//       // remove file and make sure database entry is deleted too
//       const filename = getFilenameFromUrl(post.imageUrl, post.id);
//       try {
//         const response = await fetch('http://localhost:3001/delete-downloaded-image', {
//           method: 'POST',
//           headers: { 'Content-Type': 'application/json' },
//           body: JSON.stringify({ filename, id: post.id })
//         });
//         const data = await response.json();
//         if (!response.ok) {
//           console.warn('HTTP error deleting file', response.status, data.error || data);
//           showToast('Failed to delete file: ' + (data.error || `HTTP ${response.status}`), 'error');
//         } else if (data.success) {
//           // also attempt client‑side removal in case server-side failed silently
//           if (typeof dbStore !== 'undefined' && dbStore && post && post.id) {
//             try { await dbStore.removeDownloadedPost(post.id); window.updateAppLoadingDownloadCount(); } catch (e) { console.warn('Failed to remove downloaded post from dbStore', e); showToast('Could not remove record from database', 'error'); }
//           }
//           link.dataset.downloaded = 'false';
//           downloadBtn.innerHTML = '<i class="fas fa-download"></i>';
//           downloadBtn.classList.remove('downloaded');
//           downloadBtn.title = 'Download';
//           if (hoverHandlers) {
//             downloadBtn.removeEventListener('mouseenter', hoverHandlers.mouseEnterHandler);
//             downloadBtn.removeEventListener('mouseleave', hoverHandlers.mouseLeaveHandler);
//             hoverHandlers = null;
//           }
//           if (window.isViewingDownloadsGallery) {
//             // Remove from UI immediately if in downloads gallery
//             downloadBtn.remove();
//             downloadBtn = null;
//             link.style.opacity = '0.25';
//           }
//         } else {
//           console.warn('Server reported deletion failure:', data.error || data);
//           showToast('Failed to delete file: ' + (data.error || 'unknown'), 'error');
//         }
//       } catch (error) {
//         console.error('Failed to delete:', error);
//         showToast('Error deleting file: ' + (error.message || error), 'error');
//       }
//     } else {
//       const currentSearchInput = document.getElementById('search-filter-input')?.value.trim();

//       // User requested download — create toast immediately
//       let toast = null;
//       try { toast = window.createDownloadToast(`dl-${post.id}-${Date.now()}`, String(post.id)); if (toast) toast.update(2, 'Queued'); } catch (e) { /* ignore */ }

//       downloadBtn.innerHTML = '<i class="fas fa-circle-notch fa-spin loading-artist"></i>';
//       downloadBtn.disabled = true;
//       progressContainer.style.display = 'block';

//       // Download file
//       const filename = getFilenameFromUrl(post.imageUrl, post.id);
      
//       // Fetch artist if not known
//       if (post.artists.length === 0 || post.artists[0] === '?' || !post.artists || post.artists[0] === 'Unknown') {
//         const postId = post.id;
//         const postSource = post.source;
//         try {
//           const fetchedArtists = await fetchArtistForPost(postId, postSource, post.tags);
//           post.artists = Array.isArray(fetchedArtists)
//             ? (fetchedArtists.length ? fetchedArtists : ['Unknown'])
//             : [fetchedArtists || 'Unknown'];
//         } catch (err) {
//           console.error('Error fetching artist for download:', err);
//           showToast('Error fetching artist info: ' + (err.message || err), 'error');
//           post.artists = ['Unknown'];
//         }
//       }

//       let artist = "Unknown";
//       if (post.artists && post.artists.length > 0) {
//         artist = post.artists[0];
//         post.artists.forEach(a => {
//           if (a.toLowerCase() == currentSearchInput?.toLowerCase()) {
//             artist = a;
//           }
//         });
//       }

//       downloadBtn.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i>';

//       try {
//         // Enqueue download through pipeline (retries handled centrally)
//         const task = {
//           postId: post.id,
//           imageUrl: post.imageUrl,
//           filename,
//           postDiv: link,
//           downloadBtn,
//           progressBar,
//           progressContainer,
//           toast
//         };

//         await downloadQueue.enqueue(task);

//         // On success: Save post to dbStore and update preview UI
//         if (typeof dbStore !== 'undefined' && dbStore && post && post.id) {
//           const postToSave = { ...post };
//           postToSave.artist = artist;
//           postToSave.downloadedAt = Date.now();
//           try { await dbStore.saveDownloadedPost(postToSave); } catch (e) { console.warn('Failed to save downloaded post to dbStore', e); }
//         }
//         const mediaElement = link.querySelector('img, video');
//         if (mediaElement) {
//           mediaElement.dataset.author = artist;
//         }
//         progressBar.style.width = '100%';
//         setTimeout(() => {
//           link.dataset.downloaded = 'true';
//           downloadBtn.innerHTML = '<i class="fas fa-check"></i>';
//           downloadBtn.classList.add('downloaded');
//           downloadBtn.title = 'Delete';
//           downloadBtn.disabled = false;
//             progressContainer.style.display = 'none';
//             progressBar.style.width = '0%';

//             // Add hover handlers to swap between check and X icons
//             const mouseEnterHandler = () => {
//               downloadBtn.innerHTML = '<i class="fas fa-times"></i>';
//             };
//             const mouseLeaveHandler = () => {
//               downloadBtn.innerHTML = '<i class="fas fa-check"></i>';
//             };
//             hoverHandlers = { mouseEnterHandler, mouseLeaveHandler };

//             downloadBtn.addEventListener('mouseenter', mouseEnterHandler);
//             downloadBtn.addEventListener('mouseleave', mouseLeaveHandler);

//             // finalize toast
//             if (post.imageUrl.toLowerCase().match(/\.(mp4|webm|mov)(\?|$)/)) {
//               if (task.toast) task.toast.done(true, 'Completed', post.sampleUrl);
//             } else {
//               if (task.toast) task.toast.done(true, 'Completed', post.imageUrl);
//             }
//           }, 300);    
//       } catch (error) {
//         console.error('Download failed:', error);
//         showToast('Download failed: ' + (error.message || error), 'error');
//         downloadBtn.innerHTML = '<i class="fas fa-download"></i>';
//         downloadBtn.disabled = false;
//         progressContainer.style.display = 'none';
//         progressBar.style.width = '0%';
//         // finalize toast as failed
//         if (toast) toast.done(false, 'Failed');
//       }
//     }
//   });
  
//   link.appendChild(downloadBtn);
//   link.appendChild(progressContainer);
  
//   return link;
// }

// Helper function to create a rating wrapper with star buttons and download button
function createRatingWrapper(post, container, downloadBtn) {
  const wrapper = document.createElement('div');
  wrapper.className = 'booru-rating-wrapper';
  // Always visible - shows both stars and button
  
  // Create rating stars container
  const starsContainer = document.createElement('div');
  starsContainer.className = 'booru-rating-stars';
  
  // Get current rating from post (0-5)
  const currentRating = post.rating || 0;
  
  // Create 5 star buttons
  for (let i = 1; i <= 5; i++) {
    const starBtn = document.createElement('button');
    starBtn.className = 'booru-rating-star';
    starBtn.dataset.rating = i;
    starBtn.innerHTML = '<i class="fas fa-star"></i>';
    starBtn.title = `Rate ${i} star${i !== 1 ? 's' : ''}`;
    
    // Highlight stars up to current rating
    if (i <= currentRating) {
      starBtn.classList.add('active');
    }
    
    // Hover effect - highlight stars up to hovered star
    starBtn.addEventListener('mouseenter', () => {
      const rating = parseInt(starBtn.dataset.rating);
      const download = wrapper.querySelector('.booru-download-btn');
      starsContainer.querySelectorAll('.booru-rating-star').forEach((s, idx) => {
        if (idx + 1 <= rating) {
          s.classList.add('hover');
        } else {
          s.classList.remove('hover');
        }
      });
      download.classList.add('hover');
    });
    
    starBtn.addEventListener('mouseleave', () => {
      const download = wrapper.querySelector('.booru-download-btn');
      download.classList.remove('hover');
    });
    
    // Click handler - update rating or trigger download
    starBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      
      const rating = parseInt(starBtn.dataset.rating);
      const downloadBtn = wrapper.querySelector('.booru-download-btn');
      const isDownloaded = container.dataset.downloaded === 'true';
      
      if (!isDownloaded && downloadBtn) {
        // Post not yet downloaded - simulate download button click
        // This will trigger the download process and then set the rating
        post.desiredRating = rating; // Store desired rating to set after download
        
        // Update stars UI immediately for visual feedback
        starsContainer.querySelectorAll('.booru-rating-star').forEach((s, idx) => {
          if (idx + 1 <= rating) {
            s.classList.add('active');
          } else {
            s.classList.remove('active');
          }
        });
        
        downloadBtn.click();
      } else {
        // Post already downloaded - just update the rating
        try {
          // Update rating in database via server
          const response = await fetch('http://localhost:3001/api/update-post-rating', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: post.id, rating: rating })
          });
          
          const data = await response.json();
          if (!response.ok) {
            console.warn('Failed to update rating:', data.error);
            showToast('Failed to update rating: ' + (data.error || 'Unknown error'), 'error');
            return;
          }
          
          // Update UI - highlight all stars up to clicked rating
          starsContainer.querySelectorAll('.booru-rating-star').forEach((s, idx) => {
            if (idx + 1 <= rating) {
              s.classList.add('active');
            } else {
              s.classList.remove('active');
            }
          });
          
          // Update post object
          post.rating = rating;
        } catch (error) {
          console.error('Failed to update post rating:', error);
          showToast('Error updating rating: ' + (error.message || error), 'error');
        }
      }
    });
    
    starsContainer.appendChild(starBtn);
  }
  
  // Clear hover effect when leaving container
  starsContainer.addEventListener('mouseleave', () => {
    starsContainer.querySelectorAll('.booru-rating-star').forEach(s => {
      s.classList.remove('hover');
    });
  });
  
  // Add download button to wrapper first (will appear on right due to flex-direction: row-reverse)
  if (downloadBtn) {
    wrapper.appendChild(downloadBtn);
  }
  
  // Add stars to wrapper second (will appear on left due to flex-direction: row-reverse)
  wrapper.appendChild(starsContainer);
  
  return wrapper;
}

function queueCorruptedDownloadsPrompt(post) {
  if (!window.isViewingDownloadsGallery || !post || !post.id || typeof showConfirmToast !== 'function') {
    return;
  }

  if (!window._corruptDownloadsPromptedKeys) {
    window._corruptDownloadsPromptedKeys = new Set();
  }
  if (!window._corruptDownloadsQueue) {
    window._corruptDownloadsQueue = new Map();
  }

  const postKey = `${post.source || ''}:${normalizePostId(post.id)}`;
  if (window._corruptDownloadsPromptedKeys.has(postKey)) {
    return;
  }

  window._corruptDownloadsQueue.set(postKey, post);

  if (window._corruptDownloadsPromptTimer) {
    return;
  }

  window._corruptDownloadsPromptTimer = setTimeout(() => {
    window._corruptDownloadsPromptTimer = null;
    const queued = window._corruptDownloadsQueue ? Array.from(window._corruptDownloadsQueue.values()) : [];
    window._corruptDownloadsQueue = new Map();

    if (queued.length === 0) {
      return;
    }

    queued.forEach(item => {
      const key = `${item.source || ''}:${normalizePostId(item.id)}`;
      window._corruptDownloadsPromptedKeys.add(key);
    });

    const count = queued.length;
    const noun = count === 1 ? 'post' : 'posts';
    showConfirmToast(
      `Cannot read ${count} downloaded ${noun} (likely corrupted). Remove from database and delete local files?`,
      async () => {
        if (typeof dbStore === 'undefined' || !dbStore) {
          showToast('Database is unavailable; cannot remove corrupted posts', 'error');
          return;
        }
        let removedCount = 0;
        for (const item of queued) {
          const filename = getFilenameFromUrl(item.imageUrl, item.id);
          try {
            const response = await fetch('http://localhost:3001/delete-downloaded-image', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ filename, id: item.id })
            });
            const data = await response.json();
            if (!response.ok || !data.success) {
              throw new Error(data.error || `HTTP ${response.status}`);
            }
            removedCount++;
          } catch (error) {
            console.error(`Failed to delete corrupted file for post ${item.id}:`, error);
            try {
              await dbStore.removeDownloadedPost(item.id);
              removedCount++;
            } catch (dbError) {
              console.error(`Failed to remove corrupted post ${item.id} from database:`, dbError);
            }
          }
        }
        if (removedCount > 0) {
          showToast(`Removed ${removedCount} corrupted downloaded ${noun}`, 'success');
        } else {
          showToast('Could not remove corrupted posts', 'error');
        }
        if (typeof window.updateAppLoadingDownloadCount === 'function') {
          window.updateAppLoadingDownloadCount(-removedCount);
        }
        if (window.isViewingDownloadsGallery && typeof showDownloadsGallery === 'function') {
          window.location.reload();
        }
      },
      () => {
        console.log('User chose not to remove corrupted downloaded posts');
      }
    );
  }, 150);
}

function createBooruImageElement(post, maxHeight = null, imageWidth = null, isNewArtistPost = false) {

  const loader = document.createElement('span');
  loader.className = 'item-image-loader';
  const loaderInner = document.createElement('span');
  loaderInner.className = 'item-image-loader-inner';
  loader.appendChild(loaderInner);

  const container = document.createElement('div');
  container.className = 'booru-image-item';
  container.dataset.score = post.score || 0;
  container.dataset.tags = post.tags ? post.tags.join(' ') : '';
  container.dataset.artist = Array.isArray(post.artist) ? post.artist.join(', ') : (post.artist || (post.artists ? post.artists.join(', ') : 'Unknown'));
  container.dataset.postId = normalizePostId(post.id);
  container.dataset.postSource = post.source;
  container.dataset.url = post.url;
  container.dataset.aspectRatio = post.aspectRatio || 1;

  if (isNewArtistPost) {
    const newTag = document.createElement('span');
    newTag.className = 'booru-item-new-tag';
    newTag.textContent = 'NEW';
    container.appendChild(newTag);
  }

  container.appendChild(loader);

  const dataIndex = post.dataIndex;
  const qualityUrl = post?.imageUrl?.toLowerCase() || 'Unknown';
  // Check mediaType first (for pre-extracted file types from scraper), then URL
  const isVideo = post.mediaType === 'video' || qualityUrl.endsWith('.mp4') || qualityUrl.endsWith('.webm') || qualityUrl.endsWith('.mov') || qualityUrl.includes('.mp4?') || qualityUrl.includes('.webm?') || qualityUrl.includes('.mov?');
  const isGif = !isVideo && (post.mediaType === 'gif' || qualityUrl.endsWith('.gif') || qualityUrl.includes('.gif?'));
  const useHighQuality = (!isVideo && typeof showHighQualityGallery !== 'undefined') ? showHighQualityGallery : false;

  // Determine if this is a scraper post
  const sourceConfig = post.source ? booruSourcesManager.getSource(post.source) : null;
  const isScraperPost = post._isScraperPost === true || (sourceConfig && sourceConfig.type === 'scraper');

  let mediaElement = document.createElement('img');
  mediaElement.alt = post.title || 'Unknown Title';

  const width = 400;
  const height = Math.round(width * container.dataset.aspectRatio);
  mediaElement.setAttribute('width', width);
  mediaElement.setAttribute('height', height);
  
  mediaElement.style.width = '100%';
  mediaElement.style.height = '100%';
  mediaElement.style.objectFit = 'cover';
  mediaElement.style.opacity = '1';
  mediaElement.style.opacity = '0';
  mediaElement.dataset.aspectRatio = container.dataset.aspectRatio;
  mediaElement.dataset.imageUrl = qualityUrl;
  mediaElement.dataset.thumbnailUrl = post.thumbnailUrl;
  mediaElement.dataset.sampleUrl = post.sampleUrl || '';
  mediaElement.dataset.tags = post.tags.join(' ');
  mediaElement.dataset.isScraperPost = isScraperPost ? 'true' : 'false';
  mediaElement._scraperDetailsLoaded = post._scraperDetailsLoaded === true;
  mediaElement.dataset.author = Array.isArray(post.artist) ? post.artist.join(', ') : (post.artist || post.author || 'Unknown');
  mediaElement.dataset.title = post.title || '';
  mediaElement.dataset.createdAt = post.createdAt || '';
  mediaElement.dataset.tagInfo = JSON.stringify(post.tag_info || []);

  if (isVideo) {
    container.classList.add('file-type-video');
    mediaElement.dataset.isVideo = 'true';
  } else if (isGif) {
    container.classList.add('file-type-gif');
    mediaElement.dataset.isGif = 'true';
  } else {
    container.classList.add('file-type-image');
  }
  if (typeof dataIndex !== 'undefined') {
    mediaElement.setAttribute('data-index', dataIndex);
  }
  
  mediaElement.addEventListener('load', async () => {
    mediaElement.style.opacity = '1';
    mediaElement.classList.add('loaded');
    loader.remove();
    
    // Update artist loaded dates when post is displayed in gallery
    try {
      // Get post data from window.booruPosts
      const postId = container.dataset.postId;
      const postSource = container.dataset.postSource;
      let postData = null;
      
      if (window.booruPosts && postId && postSource) {
        postData = window.booruPosts.find(p => normalizePostId(p.id) === postId && p.source === postSource);
      }
      
      // Update artist loaded dates if post has artists and a creation date
      if (postData) {
        const createdAt = postData.createdAt;
        const artists = postData.artist || postData.artists;
        
        if (createdAt && artists) {
          // Ensure artists is an array
          const artistList = Array.isArray(artists) ? artists : (artists ? [artists] : []);
          
          // Only update if we have artists
          if (artistList.length > 0 && typeof dbStore !== 'undefined') {
            try {
              await dbStore.updateArtistLoadedDates(artistList, createdAt);
            } catch (error) {
              // Log but don't break UI
              console.warn('Failed to update artist loaded dates:', error);
            }
          }
        }
      }
    } catch (error) {
      // Log but don't break UI
      console.warn('Error in artist tracking:', error);
    }
    
    // Extract actual aspect ratio from loaded thumbnail
    if (mediaElement.naturalWidth && mediaElement.naturalHeight) {
      const postId = container.dataset.postId;
      const postSource = container.dataset.postSource;
      
      let post = null;
      let sourceConfig = null;
      if (window.booruPosts && postId && postSource) {
        post = window.booruPosts.find(p => normalizePostId(p.id) === postId && p.source === postSource);
      }
      
      // Get source config to check if aspect ratio should be inverted
      if (postSource && typeof booruSourcesManager !== 'undefined' && booruSourcesManager.sources) {
        sourceConfig = booruSourcesManager.sources.find(s => s.id === postSource);
      }
      
      let actualAspectRatio = mediaElement.naturalWidth / mediaElement.naturalHeight;
      
      // Invert aspect ratio if the source config specifies it
      if (sourceConfig && sourceConfig.gallery?.invertAspectRatio) {
        actualAspectRatio = mediaElement.naturalHeight / mediaElement.naturalWidth;

        const preloadedRatio = parseFloat(container.dataset.aspectRatio) || 1;
        
        // Update if aspect ratio changed
        if (Math.abs(actualAspectRatio - preloadedRatio) > 0.01) {
          container.dataset.aspectRatio = actualAspectRatio;
          mediaElement.dataset.aspectRatio = actualAspectRatio;
          
          // Update height attribute for gallery layout
          const width = 400;
          const newHeight = Math.round(width * actualAspectRatio);
          mediaElement.setAttribute('width', width);
          mediaElement.setAttribute('height', newHeight);
          
          // CRITICAL: Update the post object in window.booruPosts so it gets saved to database
          const postId = container.dataset.postId;
          const postSource = container.dataset.postSource;
          if (window.booruPosts && postId && postSource) {
            const postIndex = window.booruPosts.findIndex(p => normalizePostId(p.id) === postId && p.source === postSource);
            if (postIndex >= 0) {
              window.booruPosts[postIndex].aspectRatio = actualAspectRatio;
            }
          }
          
        }
      }
    }
    
    // Cache thumbnail after successful load (avoid duplicate fetch before load)
    // Use the cache tab ID captured at element creation time, not current activeTabId
    const cacheTabId = mediaElement.dataset.cacheTabId || (typeof activeTabId !== 'undefined' ? activeTabId : null);
    const resolvedThumbnailUrl = mediaElement.dataset.resolvedThumbnailUrl;
    const isVideoSource = resolvedThumbnailUrl && (resolvedThumbnailUrl.endsWith('.mp4') || resolvedThumbnailUrl.endsWith('.webm') || resolvedThumbnailUrl.endsWith('.mov'));
    const cacheKey = isVideoSource ? `video-thumbnail:${resolvedThumbnailUrl}` : resolvedThumbnailUrl;
    if (cacheTabId && cacheKey && !getCachedThumbnailUrl(cacheTabId, cacheKey)) {
      cacheThumbnailBlobForTab(cacheTabId, resolvedThumbnailUrl, cacheKey).catch(() => {});
    }

    // Check if mouse position is within image boundaries and show preview
    if (!previewFrozen && typeof showPreviewForElement === 'function') {
      const rect = mediaElement.getBoundingClientRect();
      const isHovering = lastMouseX >= rect.left && lastMouseX <= rect.right &&
                        lastMouseY >= rect.top && lastMouseY <= rect.bottom;
      if (isHovering) {
        if (typeof lastHoveredElement !== 'undefined') {
          window.booruLastHoveredElement = mediaElement;
        }
        showPreviewForElement(mediaElement);
      }
    }
  }, { once: true });
  
  mediaElement.addEventListener('error', (e) => {
    loader.style.display = 'none';
    mediaElement.style.display = 'none';

    try {
      const attemptedThumbUrl = mediaElement.dataset.thumbnailToLoad || mediaElement.currentSrc || mediaElement.src || '';
      const isVideoThumbnailRequest = attemptedThumbUrl.includes('/video-thumbnail?url=');
      let isLocalDownloadedFile = false;
      if (isVideoThumbnailRequest) {
        const thumbUrl = new URL(attemptedThumbUrl);
        const originalVideoUrl = thumbUrl.searchParams.get('url') || '';
        isLocalDownloadedFile = /\/serve-local-file\//i.test(originalVideoUrl);
      }
      if (window.isViewingDownloadsGallery && isVideoThumbnailRequest && isLocalDownloadedFile && container.dataset.downloaded === 'true') {
        queueCorruptedDownloadsPrompt(post);
      }
    } catch (err) {
      console.warn('Failed to determine if thumbnail error came from local downloaded video:', err);
    }

    const errorDiv = document.createElement('div');
    errorDiv.style.cssText = `
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--bg-darkest);
      color: var(--text-secondary);
      font-size: 12px;
      text-align: center;
      padding: 10px;
    `;
    errorDiv.innerHTML = '<i class="fas fa-exclamation-triangle errorDivIcon"></i>Failed to load';
    container.appendChild(errorDiv);
  }, { once: true });
  
  mediaElement.decoding = 'async';
  mediaElement.loading = 'lazy';
  // Always store the LOW quality (thumbnail) URL in resolvedThumbnailUrl
  // This is crucial for updateGalleryImageQuality() to work correctly
  let resolvedThumbnailUrl = getImageUrl(post.thumbnailUrl || post.sampleUrl || qualityUrl);
  mediaElement.dataset.resolvedThumbnailUrl = resolvedThumbnailUrl;
  
  // Determine which URL to use for initial display based on current quality toggle state
  let initialDisplayUrl = useHighQuality ? getImageUrl(qualityUrl) : resolvedThumbnailUrl;
  
  const currentTabId = typeof activeTabId !== 'undefined' ? activeTabId : null;
  // IMPORTANT: Store cache tab ID at creation time so load event uses correct cache even if activeTabId changes
  mediaElement.dataset.cacheTabId = currentTabId || '';
  const isVideoSource = initialDisplayUrl.endsWith('.mp4') || initialDisplayUrl.endsWith('.webm') || initialDisplayUrl.endsWith('.mov');
  const cacheKey = isVideoSource ? `video-thumbnail:${initialDisplayUrl}` : initialDisplayUrl;
  const cachedThumbnailUrl = currentTabId && cacheKey ? getCachedThumbnailUrl(currentTabId, cacheKey) : null;
  
  // Store thumbnail load info in dataset for batch loading
  if (cachedThumbnailUrl) {
    mediaElement.dataset.thumbnailToLoad = cachedThumbnailUrl;
  } else if (isVideoSource) {
    const backendThumbnailUrl = `http://localhost:3001/video-thumbnail?url=${encodeURIComponent(initialDisplayUrl)}`;
    mediaElement.dataset.thumbnailToLoad = backendThumbnailUrl;
  } else {
    mediaElement.dataset.thumbnailToLoad = initialDisplayUrl;
  }
  
  // DON'T set src here - it will be set by batch loader
  // mediaElement.src will be set in startBatchThumbnailLoading
  
  if (useHighQuality) {
    mediaElement.dataset.highQualityLoaded = 'true';
    mediaElement.dataset.highQualityUrl = mediaElement.dataset.thumbnailToLoad;
  }
  
  container.appendChild(mediaElement);
  
  // Add overlay div
  const itemOverlay = document.createElement('div');
  itemOverlay.className = 'item-overlay';

  if (isScraperPost)
    itemOverlay.classList.add(mediaElement.dataset.isScraperPost === 'true' ? 'scraper-post-overlay' : '');;
  
  container.appendChild(itemOverlay);
  
  container.addEventListener('click', (e) => { 
    openBooruLightbox(post.imageUrl, post.id, post.source);
  });
  
  container.addEventListener('mousedown', (e) => {
    if (e.button === 1) {
      e.preventDefault();
      e.stopPropagation();
      if (downloadBtn)
        downloadBtn.click();
      return false;
    }
  });
  
  // Add download button
  let downloadBtn = document.createElement('button');
  downloadBtn.className = 'booru-download-btn';
  downloadBtn.innerHTML = '<i class="fas fa-download"></i>';
  downloadBtn.title = 'Download';
  
  // Add progress bar (hidden by default)
  const progressContainer = document.createElement('div');
  progressContainer.className = 'booru-download-progress';
  progressContainer.style.display = 'none';
  const progressBar = document.createElement('div');
  progressBar.className = 'booru-download-progress-bar';
  progressBar.style.width = '0%';
  progressContainer.appendChild(progressBar);
  
  // Create rating wrapper (will contain stars and button)
  const ratingWrapper = createRatingWrapper(post, container, downloadBtn);
  
  // Store download state
  // First check if post has downloadedAt flag (from restored tab data)
  let isDownloaded = !!(post.downloadedAt || post.downloaded_at);
  container.dataset.downloaded = isDownloaded ? 'true' : 'false';
  
  // Update button immediately if already downloaded
  if (isDownloaded) {
    downloadBtn.innerHTML = '<i class="fas fa-check"></i>';
    downloadBtn.classList.add('downloaded');
    downloadBtn.title = 'Delete';
  }
  
  // Store hover handlers for removal later
  let hoverHandlers = null;
  
  // Check if this image is actually downloaded on disk (to verify and update state)
  if (window.downloadFolder) {
    const filename = getFilenameFromUrl(post.imageUrl, post.id);
    fetch('http://localhost:3001/check-downloaded-images', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filenames: [filename] })
    })
    .then(res => res.json())
    .then(data => {
      if (data.downloaded && data.downloaded[filename]) {
        const localUrl = `http://localhost:3001/serve-local-file/${encodeURIComponent(filename)}`;
        container.dataset.downloaded = 'true';
        downloadBtn.innerHTML = '<i class="fas fa-check"></i>';
        downloadBtn.classList.add('downloaded');
        downloadBtn.title = 'Delete';

        if (!isVideo) {
          if (mediaElement) {
            mediaElement.dataset.highQualityLoaded = 'true';
            if (mediaElement.src !== localUrl) {
              mediaElement.src = localUrl;
            }
          }

          const previewImg = booruPreviewMediaContainer.querySelector('img');
          if (previewImg && previewImg.dataset.postId === container.dataset.postId && previewImg.dataset.postSource === container.dataset.postSource) {
            previewImg.src = localUrl;
          }
        }

        // Add hover handlers to swap between check and X icons
        const mouseEnterHandler = () => {
          downloadBtn.innerHTML = '<i class="fas fa-times"></i>';
        };
        const mouseLeaveHandler = () => {
          downloadBtn.innerHTML = '<i class="fas fa-check"></i>';
        };
        hoverHandlers = { mouseEnterHandler, mouseLeaveHandler };

        downloadBtn.addEventListener('mouseenter', mouseEnterHandler);
        downloadBtn.addEventListener('mouseleave', mouseLeaveHandler);
      } else if (isDownloaded && container.dataset.downloaded === 'true') {
        // File was marked as downloaded but is not on disk - reset state
        container.dataset.downloaded = 'false';
        downloadBtn.innerHTML = '<i class="fas fa-download"></i>';
        downloadBtn.classList.remove('downloaded');
        downloadBtn.title = 'Download';
      }
    })
    .catch(err => {
      console.error('Failed to check download status:', err);
      showToast('Error checking download status: ' + (err.message || err), 'error');
    });
  } else if (isDownloaded) {
    // downloadFolder not set, but post is marked as downloaded - add hover handlers anyway
    const mouseEnterHandler = () => {
      downloadBtn.innerHTML = '<i class="fas fa-times"></i>';
    };
    const mouseLeaveHandler = () => {
      downloadBtn.innerHTML = '<i class="fas fa-check"></i>';
    };
    hoverHandlers = { mouseEnterHandler, mouseLeaveHandler };

    downloadBtn.addEventListener('mouseenter', mouseEnterHandler);
    downloadBtn.addEventListener('mouseleave', mouseLeaveHandler);
  }
  
  downloadBtn.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    // Prevent navigation
    if (e.button === 1) return false;

    const isDownloaded = container.dataset.downloaded === 'true';
    if (isDownloaded) {
      // remove file and make sure database entry is deleted too
      const filename = getFilenameFromUrl(post.imageUrl, post.id);
      container.dataset.downloaded = 'false';
      try {
        const response = await fetch('http://localhost:3001/delete-downloaded-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename, id: post.id })
        });
        const data = await response.json();
        if (!response.ok) {
          container.dataset.downloaded = 'true';
          console.warn('HTTP error deleting file', response.status, data.error || data);
          showToast('Failed to delete file: ' + (data.error || `HTTP ${response.status}`), 'error');
        } else if (data.success) {
          if (typeof window.updateAppLoadingDownloadCount === 'function') {
            window.updateAppLoadingDownloadCount(-1);
          }
          
          container.dataset.downloaded = 'false';
          downloadBtn.innerHTML = '<i class="fas fa-download"></i>';
          downloadBtn.classList.remove('downloaded');
          downloadBtn.title = 'Download';
          
          // Clear star ratings visually when post is deleted
          const starsContainer = ratingWrapper.querySelector('.booru-rating-stars');
          if (starsContainer) {
            starsContainer.querySelectorAll('.booru-rating-star').forEach(s => {
              s.classList.remove('active');
              s.classList.remove('hover');
            });
          }
          
          if (hoverHandlers) {
            downloadBtn.removeEventListener('mouseenter', hoverHandlers.mouseEnterHandler);
            downloadBtn.removeEventListener('mouseleave', hoverHandlers.mouseLeaveHandler);
            hoverHandlers = null;
          }
          if (window.isViewingDownloadsGallery) {
            // Remove from UI immediately if in downloads gallery
            downloadBtn.parentElement.remove();
            downloadBtn = null;
            container.style.opacity = '0.25';
          }
        } else {
          console.warn('Server reported deletion failure:', data.error || data);
          showToast('Failed to delete file: ' + (data.error || 'unknown'), 'error');
        }
      } catch (error) {
        container.dataset.downloaded = 'true';
        console.error('Failed to delete:', error);
        showToast('Error deleting file: ' + (error.message || error), 'error');
      }
    } else {
      const currentSearchInput = document.getElementById('search-filter-input')?.value.trim();

      // User requested download — create toast immediately
      let toast = null;
      try { toast = window.createDownloadToast(`dl-${post.id}-${Date.now()}`, String(post.id)); if (toast) toast.update(0, 'Queued'); } catch (e) { /* ignore */ }

      downloadBtn.innerHTML = '<i class="fas fa-circle-notch fa-spin loading-artist"></i>';
      downloadBtn.disabled = true;
      progressContainer.style.display = 'block';

      // For scraper sources: ALWAYS fetch fresh full details and quality image before downloading
      // Detect by: (1) flag set, OR (2) source is configured as scraper type
      // This ensures we get the best quality regardless of whether details were loaded before
      const sourceConfig = post.source ? booruSourcesManager.getSource(post.source) : null;
      const isScraperPost = post._isScraperPost === true || (sourceConfig && sourceConfig.type === 'scraper');
      
      if (isScraperPost) {
        try {
          if (toast) toast.update(0, 'Fetching details...');
          const detail = await fetchScraperPostDetails(post.id, post.source);
          
          // Use returned detail data to update post object
          if (detail) {
            if (detail.detailImageUrl) {
              // Normalize URL: remove double slashes
              post.imageUrl = detail.detailImageUrl.replace(/([^:]\/)\/+/g, '$1').trim();
            }
            if (detail.tags && detail.tags.artist && detail.tags.artist.length > 0) {
              post.artists = detail.tags.artist;
            }
            if (detail.tags && detail.tags.artists && detail.tags.artists.length > 0) {
              post.artists = detail.tags.artists;
            }
            if (detail.tags && detail.tags.general && detail.tags.general.length > 0) {
              post.tags = detail.tags.general;
            }
            if (detail.uploadDate) {
              post.createdAt = detail.uploadDate;
            }
          }
        } catch (err) {
          if (toast) toast.update(0, 'Failed to fetch details');
          // Continue anyway with what we have
        }
      }
      
      // Ensure artists is always an array
      if (!Array.isArray(post.artists)) {
        post.artists = [];
      }
      if (!Array.isArray(post.tags)) {
        post.tags = [];
      }

      // Download file
      const filename = getFilenameFromUrl(post.imageUrl, post.id);
      
      // Fetch artist if not known
      if (post.artists.length === 0 || post.artists[0] === '?' || !post.artists || post.artists[0] === 'Unknown') {
        const postId = post.id;
        const postSource = post.source;
        try {
          const fetchedArtists = await fetchArtistForPost(postId, postSource, post.tags);
          post.artists = Array.isArray(fetchedArtists)
            ? (fetchedArtists.length ? fetchedArtists : ['Unknown'])
            : [fetchedArtists || 'Unknown'];
        } catch (err) {
          console.error('Error fetching artist for download:', err);
          showToast('Error fetching artist info: ' + (err.message || err), 'error');
          post.artists = ['Unknown'];
        }
      }

      let artist = "Unknown";
      if (post.artists && post.artists.length > 0) {
        artist = post.artists[0];
        post.artists.forEach(a => {
          if (a.toLowerCase() == currentSearchInput?.toLowerCase()) {
            artist = a;
          }
        });
      }

      downloadBtn.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i>';

      // Get media element for tracking
      const mediaElement = container?.querySelector('img, video');

      try {
        // Record download timestamp when initiated (before enqueue)
        const downloadInitiatedAt = Date.now();
        
        // Detect if this is from the homepage gallery
        const isFromHomepage = window.isViewingHomepage;

        // Create task - loadAndDownloadPost will handle both HQ loading and downloading
        const task = {
          postId: post.id,
          imageUrl: post.imageUrl,
          filename,
          postDiv: container,
          downloadBtn,
          progressBar,
          progressContainer,
          toast,
          post: post, // Include full post object for later use
          fromHomepage: isFromHomepage // Mark if download initiated from homepage gallery
        };
        
        // Mark download in progress to prevent interference
        if (mediaElement) {
          mediaElement.dataset.downloadInProgress = 'true';
          // Cancel any pending HQ load timer
          if (mediaElement._hqDelayTimer) {
            clearTimeout(mediaElement._hqDelayTimer);
            mediaElement._hqDelayTimer = null;
          }
          // Abort any in-progress HQ load
          abortPendingHQLoad(post.id);
        }

        // Enqueue unified load+download task
        await downloadQueue.enqueue(task);

        // On success: Save post to dbStore and update preview UI
        // Use task.post to ensure we have the correct post object with desiredRating
        const postForSave = task.post;
        if (typeof dbStore !== 'undefined' && dbStore && postForSave && postForSave.id) {
          // If a desired rating was set (from clicking a star), update post.rating first
          if (postForSave.desiredRating !== undefined) {
            postForSave.rating = postForSave.desiredRating;
          }
          
          const postToSave = { ...postForSave };
          postToSave.artist = artist;
          postToSave.downloadedAt = downloadInitiatedAt;
          // Explicitly ensure all important fields are included (especially for scraper posts)
          postToSave.imageUrl = postForSave.imageUrl;
          postToSave.tags = postForSave.tags;
          postToSave.artists = postForSave.artists;
          postToSave.tag_info = postForSave.tag_info;
          try { await dbStore.saveDownloadedPost(postToSave); } catch (e) { console.warn('Failed to save downloaded post to dbStore', e); }

          // Keep in-memory post state in sync so tab/session restore reflects this download
          postForSave.downloadedAt = downloadInitiatedAt;
          postForSave.downloaded_at = downloadInitiatedAt;
          if (artist) {
            postForSave.artist = artist;
            postForSave.author = artist;
          }

          if (Array.isArray(window.booruPosts)) {
            const postId = String(postForSave.id);
            const postSource = String(postForSave.source || '');
            const inMemoryPost = window.booruPosts.find((p) => String(p?.id) === postId && String(p?.source || '') === postSource)
              || window.booruPosts.find((p) => String(p?.id) === postId);
            if (inMemoryPost) {
              inMemoryPost.downloadedAt = downloadInitiatedAt;
              inMemoryPost.downloaded_at = downloadInitiatedAt;
              if (artist) {
                inMemoryPost.artist = artist;
                inMemoryPost.author = artist;
              }
            }
          }

          if (typeof saveCurrentTabState === 'function') {
            saveCurrentTabState();
          }
          if (typeof saveBooruTabsToSession === 'function') {
            saveBooruTabsToSession().catch((err) => {
              console.warn('Failed to persist booru tab state after download:', err);
            });
          }
        }
        if (mediaElement) {
          mediaElement.dataset.author = artist;
        }
        progressBar.style.width = '100%';
        setTimeout(() => {
          container.dataset.downloaded = 'true';
          
          // If a desired rating was set (from clicking a star), apply it now
          if (task.post.desiredRating !== undefined) {
            const rating = task.post.desiredRating;
            task.post.rating = rating;
            delete task.post.desiredRating;
            
            // Update rating in database
            fetch('http://localhost:3001/api/update-post-rating', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: task.post.id, rating: rating })
            }).catch(err => console.warn('Failed to apply desired rating after download:', err));
            
            // Update stars UI to show the rating
            const starsContainer = ratingWrapper.querySelector('.booru-rating-stars');
            if (starsContainer) {
              starsContainer.querySelectorAll('.booru-rating-star').forEach((s, idx) => {
                if (idx + 1 <= rating) {
                  s.classList.add('active');
                } else {
                  s.classList.remove('active');
                }
              });
            }
          }
          
          // If download was from homepage gallery, clean up older posts from homepage table
          if (task.fromHomepage && task.post) {
            cleanupHomepageOlderPosts(task.post).catch(err => {
              console.warn('Failed to cleanup older posts from homepage:', err);
            });
          }
          
          // Store file size for coin animation
          if (task.totalBytes) {
            container.dataset.fileSize = task.totalBytes;
            // Trigger coin animation directly after download completes
            if (typeof window.CoinCollector !== 'undefined' && window.CoinCollector.triggerCoinAnimation) {
              const mediaElement = container.querySelector('img, video');
              if (mediaElement) {
                window.CoinCollector.triggerCoinAnimation(mediaElement, task.totalBytes);
                // Add downloaded item to the panel
                if (typeof addDownloadedItemToPanel === 'function') {
                  addDownloadedItemToPanel(mediaElement, task.post);
                }
              }
            }
          }
          downloadBtn.innerHTML = '<i class="fas fa-check"></i>';
          downloadBtn.classList.add('downloaded');
          downloadBtn.title = 'Delete';
          downloadBtn.disabled = false;
          
          progressContainer.style.display = 'none';
            progressBar.style.width = '0%';

            // Add hover handlers to swap between check and X icons
            const mouseEnterHandler = () => {
              downloadBtn.innerHTML = '<i class="fas fa-times"></i>';
            };
            const mouseLeaveHandler = () => {
              downloadBtn.innerHTML = '<i class="fas fa-check"></i>';
            };
            hoverHandlers = { mouseEnterHandler, mouseLeaveHandler };

            downloadBtn.addEventListener('mouseenter', mouseEnterHandler);
            downloadBtn.addEventListener('mouseleave', mouseLeaveHandler);

            // finalize toast
            if (post.imageUrl.toLowerCase().match(/\.(mp4|webm|mov)(\?|$)/)) {
              if (task.toast) task.toast.done(true, 'Completed', post.sampleUrl);
            } else {
              if (task.toast) task.toast.done(true, 'Completed', post.imageUrl);
            }
          }, 300);    
      } catch (error) {
        console.error('Download failed:', error);
        downloadBtn.innerHTML = '<i class="fas fa-download"></i>';
        downloadBtn.disabled = false;
        progressContainer.style.display = 'none';
        progressBar.style.width = '0%';
        // finalize toast as failed
        if (toast) toast.done(false, 'Failed');
        
        // Show download failure toast with retry and discard options
        showDownloadFailureToast(
          () => {
            // Retry callback - click download button again
            downloadBtn.click();
          },
          () => {
            // Discard callback - nothing needed, user dismissed it
          }
        );
      }
    }
  });
  
  container.appendChild(ratingWrapper);
  container.appendChild(progressContainer);
  
  return container;
}

function openBooruLightbox(imageUrl, postId, postSource) {
  // Build array of all booru image URLs for navigation and autoplay
  LightboxImages = (window.booruPosts || []).map(post => getImageUrl(post.imageUrl));
  
  // If postId is provided, find the exact post by ID for reliable matching
  // This prevents issues when high quality toggle changes image URLs
  if (postId !== undefined && postSource !== undefined) {
    LightboxIndex = (window.booruPosts || []).findIndex(post => 
      String(post.id) === String(postId) && String(post.source) === String(postSource)
    );
  } else {
    // Fallback to URL matching if no ID provided
    const proxiedUrl = getImageUrl(imageUrl);
    LightboxIndex = LightboxImages.indexOf(proxiedUrl);
  }
  
  if (LightboxIndex === -1) LightboxIndex = 0;
  
  // IMPORTANT: For scraper sources, fetch details if not already loaded
  // This ensures video/quality URLs are available when opening lightbox
  const currentPost = window.booruPosts && LightboxIndex >= 0 && LightboxIndex < window.booruPosts.length 
    ? window.booruPosts[LightboxIndex] 
    : null;
  
  if (currentPost && (currentPost._isScraperPost || (currentPost.source && booruSourcesManager?.getSource(currentPost.source)?.type === 'scraper'))) {
    // Check if details have been fetched (imageUrl would no longer be a thumbnail)
    if (currentPost.imageUrl.toLowerCase().includes('thumbnail')) {
      // Fetch details asynchronously but show lightbox immediately with what we have
      fetchScraperPostDetails(currentPost.id, currentPost.source, true).then(detail => {
        if (detail && detail.detailImageUrl) {
          const normalizedUrl = detail.detailImageUrl.replace(/([^:]\/)\/+/g, '$1').trim();
          currentPost.imageUrl = normalizedUrl;
          
          // Only update gallery DOM if it's NOT a video (can't use video src in img element)
          const isVideo = normalizedUrl.toLowerCase().endsWith('.mp4') || normalizedUrl.toLowerCase().endsWith('.webm') ||
                         normalizedUrl.toLowerCase().endsWith('.mov') || normalizedUrl.toLowerCase().includes('.mp4?') ||
                         normalizedUrl.toLowerCase().includes('.webm?') || normalizedUrl.toLowerCase().includes('.mov?');
          
          if (!isVideo) {
            // Find the img element in the gallery by post ID and source
            const galleryImg = document.querySelector(
              `.booru-image-item[data-post-id="${currentPost.id}"][data-post-source="${currentPost.source}"] img`
            );
            if (galleryImg) {
              galleryImg.dataset.imageUrl = normalizedUrl;
              // Update src to show quality version in gallery (proxied through localhost)
              galleryImg.src = getImageUrl(normalizedUrl);
            }
          }
          
          // Rebuild LightboxImages with updated URL
          LightboxImages = (window.booruPosts || []).map(post => getImageUrl(post.imageUrl));
          // Refresh the lightbox display with the new URL
          showLightboxImage(LightboxIndex);
        }
      }).catch(err => console.error('Error fetching scraper post details:', err));
    }
  }
  
  showLightboxImage(LightboxIndex);
  lightboxModal.classList.add('active', 'slideshow-mode');
}

// Track shift key state for preview freezing
let isShiftHeld = false;
let previewFrozen = false;
let tagsChangedWhileFrozen = false;
let previewMiddleClickedTags = new Set();
let lastMouseX = 0;
let lastMouseY = 0;

// Track if user is scrolling (mouse, wheel, touch, scrollbar drag)
let isScrolling = false;
let scrollBlockPreview = false;
let scrollBlockTimer = null;

// Global function to reset preview frozen state
window.resetPreviewFrozen = function() {
  isShiftHeld = false;
  previewFrozen = false;
  tagsChangedWhileFrozen = false;
  previewMiddleClickedTags.clear();
  const body = document.body;
  if (body) body.style.userSelect = '';
};

// Track mouse position globally and detect when mouse stops
let mouseStopTimer = null;

document.addEventListener('mousemove', (e) => {
  // Don't trigger preview if user has mouse over downloads artist select (prevents interference with select2 dropdown)
  const selectRect = document.querySelector('.select2-results')?.getBoundingClientRect();
  const suppportRect = document.querySelector('.toast-support')?.getBoundingClientRect();
  const downloadStatsContainer = document.querySelector('.app-loading-download-container')?.getBoundingClientRect();
  const booruPanel = document.querySelector('#booru-panel')?.getBoundingClientRect();
  const booruPanelToggle = document.querySelector('#booru-panel-toggle')?.getBoundingClientRect();
  const ratingWrapper = document.querySelector('.booru-rating-wrapper')?.getBoundingClientRect();
  const toastContainer = document.querySelector('.toast-container')?.getBoundingClientRect();
  if (selectRect && e.clientX >= selectRect.left && e.clientX <= selectRect.right &&
      e.clientY >= selectRect.top && e.clientY <= selectRect.bottom ||
      suppportRect && e.clientX >= suppportRect.left && e.clientX <= suppportRect.right &&
      e.clientY >= suppportRect.top && e.clientY <= suppportRect.bottom ||
      booruPanel && e.clientX >= booruPanel.left && e.clientX <= booruPanel.right &&
      e.clientY >= booruPanel.top && e.clientY <= booruPanel.bottom ||
      booruPanelToggle && e.clientX >= booruPanelToggle.left && e.clientX <= booruPanelToggle.right &&
      e.clientY >= booruPanelToggle.top && e.clientY <= booruPanelToggle.bottom ||
      ratingWrapper && e.clientX >= ratingWrapper.left && e.clientX <= ratingWrapper.right &&
      e.clientY >= ratingWrapper.top && e.clientY <= ratingWrapper.bottom ||
      toastContainer && e.clientX >= toastContainer.left && e.clientX <= toastContainer.right &&
      e.clientY >= toastContainer.top && e.clientY <= toastContainer.bottom
    ) {
    const previewMedia = document.querySelector('.booru-hover-preview');
    if (previewMedia) {
      previewMedia.classList.remove('active');
      pauseAllPreviewVideos();
    }
    return;
  }

  lastMouseX = e.clientX;
  lastMouseY = e.clientY;
  
  const elementsUnderCursor = document.elementsFromPoint(lastMouseX, lastMouseY);
  const mediaElement = elementsUnderCursor.find(el => 
    el.matches('.booru-image-item img, .booru-image-item video')
  );

  // Clean up scraper detail timer if moving to a different element
  if (mediaElement !== window.booruLastHoveredElement && window.booruLastHoveredElement) {
    const lastElement = window.booruLastHoveredElement;
    const lastPostId = lastElement.closest('.booru-image-item')?.dataset.postId;
    if (lastElement._scraperDetailDelayTimer) {
      clearTimeout(lastElement._scraperDetailDelayTimer);
      lastElement._scraperDetailDelayTimer = null;
    }
    // Note: don't reset _scraperDetailFetchInProgress as it might still be in progress
  }

  if (
    mediaElement &&
    typeof showPreviewForElement === 'function' &&
    mediaElement.parentElement.classList.contains('file-type-video') === false // Only reload preview if it's an image, not a video
  ) {
    window.booruLastHoveredElement = mediaElement;
    showPreviewForElement(mediaElement);
  }

  // Track modifier state for Shift and right mouse button down
  window._lastShiftHeld = (e.getModifierState && e.getModifierState('Shift')) || e.buttons === 2;
  

  // If scrolling, do not trigger preview
  if (isScrolling || scrollBlockPreview) return;

  // Clear previous timer
  if (mouseStopTimer) {
    clearTimeout(mouseStopTimer);
  }

  // Set new timer to detect when mouse stops moving
  mouseStopTimer = setTimeout(() => {
    // If scrolling, do not trigger preview
    if (isScrolling || scrollBlockPreview) return;

    // Use last tracked modifier state for Shift
    const shiftHeld = window._lastShiftHeld;

    if (previewFrozen && !shiftHeld) {
      previewFrozen = false;
      booruHoverPreview.classList.remove('frozen');
      booruHoverPreview.classList.remove('active');
      pauseAllPreviewVideos()
    }

    if (previewFrozen) return;

    const elementsUnderCursor = document.elementsFromPoint(lastMouseX, lastMouseY);
    const mediaElement = elementsUnderCursor.find(el => 
      el.matches('.booru-image-item img, .booru-image-item video')
    );

    if (
      mediaElement &&
      mediaElement.classList.contains('loaded') &&
      typeof showPreviewForElement === 'function'
    ) {
      window.booruLastHoveredElement = mediaElement;
      showPreviewForElement(mediaElement);
    }
  }, 100); // 100ms delay after mouse stops
}, { passive: true });

document.addEventListener('keydown', (e) => {
  if (e.key === 'Shift') {
    isShiftHeld = true;
    previewFrozen = true;
    booruHoverPreview.classList.add('frozen');
    document.body.style.userSelect = 'none';
  }
});

document.addEventListener('keyup', (e) => {
  if (e.key === 'Shift') {
    isShiftHeld = false;
    previewFrozen = false;
    booruHoverPreview.classList.remove('frozen');
    document.body.style.userSelect = '';
    
    // Check if mouse is over another post element
    const elementsUnderCursor = document.elementsFromPoint(lastMouseX, lastMouseY);
    const mediaElement = elementsUnderCursor.find(el => 
      el.matches('.booru-image-item img, .booru-image-item video')
    );
    
    if (mediaElement && typeof showPreviewForElement === 'function') {
      // Transition to showing the post under the cursor
      window.booruLastHoveredElement = mediaElement;
      showPreviewForElement(mediaElement);
    } else if (booruHoverPreview.classList.contains('active')) {
      // Hide preview only if no post is under the cursor
      booruHoverPreview.classList.remove('active');
      pauseAllPreviewVideos();
    }
    
    if (!window.isViewingDownloadsGallery) {
      if (tagsChangedWhileFrozen) {
        tagsChangedWhileFrozen = false;
        loadBooruImages(false);
      }
    }
    commitPreviewFrozenTagChanges();
  }
});

document.addEventListener('mousedown', (e) => {
  if (e.button === 2) {
    e.preventDefault();
    isShiftHeld = true;
    previewFrozen = true;
    booruHoverPreview.classList.add('active');
    booruHoverPreview.classList.add('frozen');
    document.body.style.userSelect = 'none';
    booruHoverPreview.querySelector('video')?.play();
  }
});

document.addEventListener('mouseup', (e) => {
  if (e.button === 2) {
    e.preventDefault();
    isShiftHeld = false;
    previewFrozen = false;
    booruHoverPreview.classList.remove('frozen');
    document.body.style.userSelect = '';
    
    // Check if mouse is over another post element
    const elementsUnderCursor = document.elementsFromPoint(e.clientX, e.clientY);
    const mediaElement = elementsUnderCursor.find(el => 
      el.matches('.booru-image-item img, .booru-image-item video')
    );
    
    if (mediaElement && typeof showPreviewForElement === 'function') {
      window.booruLastHoveredElement = mediaElement;
      showPreviewForElement(mediaElement);
    } else if (booruHoverPreview.classList.contains('active')) {
      // Hide preview only if no post is under the cursor
      booruHoverPreview.classList.remove('active');
      pauseAllPreviewVideos();
    }
    
    if (!window.isViewingDownloadsGallery) {
      if (tagsChangedWhileFrozen) {
        tagsChangedWhileFrozen = false;
        loadBooruImages(false);
      }
    }
    commitPreviewFrozenTagChanges();
  }
});

// Create hover preview for booru
const booruHoverPreview = document.createElement('div');
booruHoverPreview.className = 'booru-hover-preview';
booruHoverPreview.innerHTML = `
  <div class="booru-hover-preview-media"></div>
  <div class="booru-hover-preview-info">
    <div class="booru-hover-preview-tags"></div>
    <div class="booru-hover-preview-top"></div>
    <div class="booru-hover-preview-custom-meta"></div>
    <div class="booru-hover-preview-footer">
      <div class="booru-hover-preview-author"></div>
      <div class="booru-hover-preview-metadata">
        <span class="booru-hover-preview-id booru-tag id-tag" title="Post ID"></span>
        <span class="booru-hover-preview-source booru-tag source-tag" title="Source"></span>
        <div class="booru-hover-preview-date" title="Date Created"></div>
      </div>
    </div>
  </div>
`;
document.body.appendChild(booruHoverPreview);

const booruPreviewMediaContainer = booruHoverPreview.querySelector('.booru-hover-preview-media');
const booruPreviewTags = booruHoverPreview.querySelector('.booru-hover-preview-tags');
const booruPreviewMetadata = booruHoverPreview.querySelector('.booru-hover-preview-metadata');
const booruPreviewId = booruHoverPreview.querySelector('.booru-hover-preview-id');
const booruPreviewSource = booruHoverPreview.querySelector('.booru-hover-preview-source');
const booruPreviewAuthor = booruHoverPreview.querySelector('.booru-hover-preview-author');
const booruPreviewCustomMeta = booruHoverPreview.querySelector('.booru-hover-preview-custom-meta');
const booruPreviewDate = booruHoverPreview.querySelector('.booru-hover-preview-date');

const activeArtistRequests = new Set();

function normalizeArtistNames(raw) {
  if (Array.isArray(raw)) {
    return raw.map(a => String(a).trim()).filter(a => a.length > 0 && a !== 'Unknown');
  }
  if (typeof raw === 'string') {
    return raw.split(',').map(a => a.trim()).filter(a => a.length > 0 && a !== 'Unknown');
  }
  return [];
}

function setPreviewArtistNames(mediaElement, rawArtists) {
  const artistNames = normalizeArtistNames(rawArtists);
  if (artistNames.length === 0) {
    artistNames.push('?');
  }
  const artistText = artistNames.join(', ');
  mediaElement.dataset.author = artistText;
  if (mediaElement.parentElement) {
    mediaElement.parentElement.dataset.artist = artistText;
  }
  mediaElement.dataset.authorLoading = 'false';
  booruPreviewAuthor.innerHTML = '';
  artistNames.forEach(name => booruPreviewAuthor.appendChild(createPreviewAuthorTag(mediaElement, name)));
  return artistText;
}

function setPreviewCustomMeta(booruPreviewCustomMeta, metaTags) {
  booruPreviewCustomMeta.innerHTML = '';
  if (!metaTags || Object.keys(metaTags).length === 0) return;

  for (const [title, tagData] of Object.entries(metaTags)) {
    const color = tagData.color || null;
    const container = document.createElement('div');
    container.className = 'booru-hover-preview-metasection';
    const titleElem = document.createElement('span');
    titleElem.className = 'booru-preview-meta-title booru-tag';
    titleElem.textContent = decodeHtmlEntities(title);
    if (color) {
      titleElem.style.backgroundColor = color;
      titleElem.style.borderColor = color;
    }
    container.appendChild(titleElem);

    // tagData can be either an array of strings (legacy) or an object with tags and color
    const tags = tagData.tags || tagData;

    for (const tag of tags) {
      const decodedTag = decodeHtmlEntities(tag);
      const tagElem = document.createElement('span');
      tagElem.className = 'booru-preview-meta-tag booru-tag';
      tagElem.textContent = decodedTag;
      if (color) {
        tagElem.style.border = `2px solid ${color}`;
      }
      
      // Add click handler (only works when preview is frozen)
      tagElem.addEventListener('click', (e) => {
        if (previewFrozen && searchFilterInput) {
          e.preventDefault();
          e.stopPropagation();
          togglePreviewTagSelection(decodedTag);
        }
      });
      
      // Add middle mouse button handler
      tagElem.addEventListener('mousedown', (e) => {
        if (e.button === 1) { // Middle mouse button
          e.preventDefault();
          e.stopPropagation();
          if (previewFrozen) {
            togglePreviewMiddleTagSelection(decodedTag);
            return;
          }
          if (typeof createNewBooruTab === 'function') {
            try {
              createNewBooruTab(decodedTag);
            } catch (err) {
              showToast('Failed to create new tab for tag: ' + decodedTag + ' - ' + err.message, 'error');
            }
          }
        }
      });
      
      container.appendChild(tagElem);
    }

    booruPreviewCustomMeta.appendChild(container);
  }
}

function createPreviewAuthorTag(mediaElement, artistName) {
  const authorTag = document.createElement('span');
  authorTag.className = 'booru-tag author-tag';
  const isLoading = mediaElement.dataset.authorLoading === 'true';
  if (isLoading) {
    authorTag.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i>';
    authorTag.classList.add('loading');
  } else {
    authorTag.textContent = artistName;
  }
  authorTag.style.cursor = 'pointer';

  async function fetchAndRender(openAfterFetch = false) {
    if (authorTag.classList.contains('loading')) return;
    const postId = mediaElement.closest('.booru-image-item')?.dataset.postId;
    const postSource = mediaElement.closest('.booru-image-item')?.dataset.postSource;
    if (!postId || !postSource) return;

    authorTag.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i>';
    authorTag.classList.add('loading');
    mediaElement.dataset.authorLoading = 'true';

    try {
      const item = mediaElement.closest('.booru-image-item');
      const tagString = item?.dataset?.tags || '';
      const tags = tagString.trim().length > 0 ? tagString.trim().split(/\s+/) : undefined;
      const fetchedArtists = await fetchArtistForPost(postId, postSource, tags);
      const artistText = setPreviewArtistNames(mediaElement, fetchedArtists);

      const postIndex = booruPosts.findIndex(p => p.id == postId);
      if (postIndex !== -1) {
        booruPosts[postIndex].author = artistText;
        booruPosts[postIndex].artist = normalizeArtistNames(fetchedArtists).length
          ? normalizeArtistNames(fetchedArtists)
          : ['?'];
      }

      if (openAfterFetch && artistText !== '?') {
        if (typeof createNewBooruTab === 'function') {
          createNewBooruTab(artistText, false, artistText);
        }
      }
    } catch (err) {
      console.error('Error fetching artist:', err);
      showToast('Failed to fetch artist: ' + err.message, 'error');
      setPreviewArtistNames(mediaElement, '?');
    } finally {
      mediaElement.dataset.authorLoading = 'false';
      if (postId && activeArtistRequests.has(postId)) {
        activeArtistRequests.delete(postId);
      }
    }
  }

  authorTag.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (artistName === '?' && !authorTag.classList.contains('loading')) {
      await fetchAndRender(false);
    } else if (previewFrozen && searchFilterInput && !authorTag.classList.contains('loading') && artistName !== '?') {
      toggleTagInSearch(artistName);
    }
  });

  authorTag.addEventListener('mousedown', async (e) => {
    if (e.button !== 1) return;
    e.preventDefault();
    e.stopPropagation();
    const currentName = authorTag.textContent.trim();
    const currentIsLoading = authorTag.classList.contains('loading');
    if (currentName === '?' && !currentIsLoading) {
      await fetchAndRender(true);
    } else if (currentName !== '?' && currentName !== 'Unknown' && !currentIsLoading) {
      if (typeof createNewBooruTab === 'function') {
        createNewBooruTab(currentName, false, currentName);
      }
    }
  });

  if (authorTag.textContent == 'Unknown') {
    authorTag.classList.add('unknown-artist');
  }

  return authorTag;
}

function autoClickUnknownPreviewAuthor(postId, sourceId) {
  if (!postId) return;
  const authorTag = booruPreviewAuthor.querySelector('.author-tag');
  if (!authorTag) return;
  if (authorTag.textContent.trim() !== '?') return;
  // check if booru Source has tag API configured before attempting to fetch artist (prevents unnecessary loading indicator for sources without tag API)
  const sourceConfig = booruSourcesManager.getSource(sourceId || window.currentBooruSource);
  if (!sourceConfig || !sourceConfig.artist?.tagApiUrl) {
    authorTag.textContent = 'Unknown';
    authorTag.classList.add('unknown-artist');
    return;
  }
  if (authorTag.textContent.trim() !== '?') return;
  authorTag.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i>';
  if (activeArtistRequests.has(postId)) return;

  activeArtistRequests.add(postId);
  authorTag.dispatchEvent(new MouseEvent('click', {
    bubbles: true,
    cancelable: true,
    view: window
  }));
  authorTag.dispatchEvent(new FocusEvent('blur', {
    bubbles: true,
    cancelable: true,
    view: window
  }));
}

// Pause all preview videos — container + cache — to prevent background audio leaks
function pauseAllPreviewVideos() {
  const containerVideo = booruPreviewMediaContainer.querySelector('video');
  if (containerVideo) { try { containerVideo.pause(); } catch (e) {} }
  if (window._previewCache) {
    for (const entry of window._previewCache.values()) {
      if (entry && entry.element && entry.element.tagName === 'VIDEO') {
        try { entry.element.pause(); } catch (e) {}
      }
    }
  }
}

// Update preview metadata (tags, author, date) — shared for both video and image previews
function updatePreviewMetadata(mediaElement) {
  if (!mediaElement || !mediaElement.dataset.tags) return;
  
  const tags = mediaElement.dataset.tags.split(' ').filter(t => t.length > 0);
  booruPreviewTags.innerHTML = '';
  
  // Collect all tags that are already displayed in custom meta to exclude them from regular tags
  const customMetaTags = new Set();
  const customMetaSections = booruPreviewCustomMeta.querySelectorAll('.booru-hover-preview-metasection');
  customMetaSections.forEach(section => {
    const metaTags = section.querySelectorAll('.booru-preview-meta-tag');
    metaTags.forEach(tag => {
      customMetaTags.add(tag.textContent.toLowerCase());
    });
  });
  
  // Get current search tags for highlighting
  const rawSearchTags = searchFilterInput ? searchFilterInput.value.trim() : '';
  const { searchTagsArray } = parseTagsAndBlacklist(rawSearchTags);
  const searchTagsLower = searchTagsArray ? searchTagsArray.map(t => t.toLowerCase()) : [];
  
  tags.forEach(tag => {
    const decodedTag = decodeHtmlEntities(tag);
    const decodedTagLower = decodedTag.toLowerCase();
    
    // Skip if this tag is already in custom meta
    if (customMetaTags.has(decodedTagLower)) {
      return;
    }
    
    const tagSpan = document.createElement('span');
    tagSpan.className = 'booru-tag';
    
    // Highlight if it matches a searched tag
    if (searchTagsLower.includes(decodedTagLower)) {
      tagSpan.classList.add('searched');
    }
    
    tagSpan.textContent = decodedTag;
    const tagKey = decodedTagLower;
    if (previewMiddleClickedTags.has(tagKey)) {
      tagSpan.classList.add('middle-selected');
    }

    // Add click handler for tag (only works when preview is frozen)
    tagSpan.addEventListener('click', (e) => {
      if (previewFrozen && searchFilterInput) {
        e.preventDefault();
        e.stopPropagation();
        togglePreviewTagSelection(decodedTag);
      }
    });
    
    tagSpan.addEventListener('mousedown', (e) => {
      if (e.button === 1) { // Middle mouse button
        e.preventDefault();
        e.stopPropagation();
        if (previewFrozen) {
          togglePreviewMiddleTagSelection(decodedTag);
          return;
        }
        if (typeof createNewBooruTab === 'function') {
          try {
            createNewBooruTab(decodedTag);
          } catch (err) {
            showToast('Failed to create new tab for tag: ' + decodedTag + ' - ' + err.message, 'error');
          }
        }
      }
    });
    
    booruPreviewTags.appendChild(tagSpan);
  });

  // Render all Artists as tags
  const authorValue = mediaElement.parentElement?.dataset.artist || mediaElement.dataset.author || '?';
  setPreviewArtistNames(mediaElement, authorValue);
  
  // Display upload date if available
  booruPreviewDate.innerHTML = '';
  const createdAt = mediaElement.dataset.createdAt;
  if (createdAt && createdAt !== '') {
    const dateTag = document.createElement('span');
    dateTag.className = 'booru-tag date-tag';
    const dateObj = new Date(parseInt(createdAt) || createdAt);
    if (!isNaN(dateObj.getTime())) {
      dateTag.textContent = dateObj.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
      booruPreviewDate.appendChild(dateTag);
    }
  }
}

// ============== SCRAPER POST DETAIL FETCHER ==============

/**
 * Fetch detail page for a scraper post (full image URL, tags, artists)
 * Runs on-demand when user hovers over a scraper post or downloads it
 * @param {string} postId - The post ID
 * @param {string} sourceId - The source ID
 * @param {boolean} forceFresh - If true, always fetch fresh details even if cached (default: true for downloads)
 */
async function fetchScraperPostDetails(postId, sourceId, forceFresh = true) {
  try {
    // Find the post in DOM
    const previewItem = document.querySelector(`[data-post-id="${postId}"][data-post-source="${sourceId}"]`);
    if (!previewItem) {
      return null;
    }

    const mediaElement = previewItem.querySelector('img');
    if (!mediaElement) {
      return null;
    }

    // Get the actual post URL (not the image URL)
    const postUrl = previewItem.dataset.url;
    if (!postUrl) {
      return null;
    }

    // Skip if already loaded (ONLY if not forcing fresh fetch)
    if (!forceFresh && previewItem.hasAttribute('data-tags') && previewItem.dataset.tags && previewItem.dataset.tags !== 'loading...') {
      return { tags: previewItem.dataset.tags };
    }

    const sourceConfig = booruSourcesManager?.getSource(sourceId);
    if (!sourceConfig || !sourceConfig.scraper) {
      return null;
    }

    const scraper = sourceConfig.scraper;

    // Some scraper sources include all required data on the list page already.
    // In that case, the browser should not force a detail-page fetch.
    if (!scraper.detailImageSelector && !scraper.detailTagsSelector) {
      if (previewItem.dataset.tags) {
        return { tags: previewItem.dataset.tags };
      }
      return {
        imageUrl: previewItem.dataset.imageUrl || mediaElement?.dataset.imageUrl || mediaElement?.src,
        tags: previewItem.dataset.tags || null
      };
    }

    const detailResponse = await proxyFetch(postUrl);
    const detailHtml = await detailResponse.text();

    // Send to scraper endpoint for parsing
    const scrapeResponse = await fetch('http://localhost:3001/api/scraper/fetch-page', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        html: detailHtml,
        selectors: {
          detailImageSelector: scraper.detailImageSelector,
          detailImageAttribute: scraper.detailImageAttribute || 'src',
          detailTagsSelector: scraper.detailTagsSelector,
          detailGeneralTagsSelector: scraper.detailGeneralTagsSelector,
          detailArtistTagsSelector: scraper.detailArtistTagsSelector
        }
      })
    });

    if (!scrapeResponse.ok) {
      throw new Error(`Scraper endpoint returned ${scrapeResponse.status}`);
    }

    const scrapeData = await scrapeResponse.json();
    
    if (!scrapeData.success) {
      throw new Error(scrapeData.error || 'Failed to parse detail page');
    }

    const detail = scrapeData.data || {};

    // Update the window.booruPosts array if this post exists there
    if (window.booruPosts) {
      const postIndex = window.booruPosts.findIndex(p => 
        normalizePostId(p.id) === normalizePostId(postId) && p.source === sourceId
      );
      if (postIndex >= 0) {
        const post = window.booruPosts[postIndex];
        
        if (detail.detailImageUrl) {
          post.imageUrl = detail.detailImageUrl;
          
          // Update media type based on the detailed image URL
          const isVideo = detail.detailImageUrl.toLowerCase().endsWith('.mp4') || 
                         detail.detailImageUrl.toLowerCase().endsWith('.webm') ||
                         detail.detailImageUrl.toLowerCase().endsWith('.mov');
          const isGif = detail.detailImageUrl.toLowerCase().endsWith('.gif');
          
          if (isVideo) {
            post.mediaType = 'video';
          } else if (isGif) {
            post.mediaType = 'gif';
          } else {
            post.mediaType = 'image';
          }
        }
        
        if (detail.tags) {
          if (detail.tags.general) {
            post.tags = detail.tags.general;
          }
          if (detail.tags.artist) {
            post.artists = detail.tags.artist;
          } else if (detail.tags.artists) {
            post.artists = detail.tags.artists;
          }
        }
        
        if (detail.uploadDate) {
          post.createdAt = detail.uploadDate;
        }
        
        post._scraperDetailsLoaded = true;
      }
    }

    // Update the DOM element's dataset with fetched details
    if (detail.detailImageUrl) {
      previewItem.dataset.imageUrl = detail.detailImageUrl;
      
      // Also update the media element if it exists
      if (mediaElement) {
        mediaElement.dataset.imageUrl = detail.detailImageUrl;
        
        // Check if this is a video and set the isVideo flag
        const isVideo = detail.detailImageUrl.toLowerCase().endsWith('.mp4') || 
                       detail.detailImageUrl.toLowerCase().endsWith('.webm') ||
                       detail.detailImageUrl.toLowerCase().endsWith('.mov');
        if (isVideo) {
          mediaElement.dataset.isVideo = 'true';
          previewItem.classList.add('file-type-video');
        }

        // Check if this is a gif
        const isGif = detail.detailImageUrl.toLowerCase().endsWith('.gif');
        if (isGif) {
          previewItem.classList.add('file-type-gif');
        }
      }
    }
    
    if (detail.tags) {
      if (detail.tags.general) {
        previewItem.dataset.tags = detail.tags.general.join(' ');
        if (mediaElement) {
          mediaElement.dataset.tags = detail.tags.general.join(' ');
          mediaElement._scraperDetailsLoaded = true;
        }
      }
    }

    if (detail.tags && detail.tags.artist) {
      previewItem.dataset.artist = detail.tags.artist.join(', ');
      if (mediaElement) {
        mediaElement.dataset.author = detail.tags.artist.join(', ');
      }
    }
    
    // Also check for plural form (artists)
    if (detail.tags && detail.tags.artists) {
      previewItem.dataset.artist = detail.tags.artists.join(', ');
      if (mediaElement) {
        mediaElement.dataset.author = detail.tags.artists.join(', ');
      }
    }

    // Set upload date if available
    if (detail.uploadDate) {
      previewItem.dataset.createdAt = detail.uploadDate;
      if (mediaElement) {
        mediaElement.dataset.createdAt = detail.uploadDate;
      }
    }

    // Remove scraper-post-overlay class since details are now loaded
    const itemOverlay = previewItem.querySelector('.item-overlay');
    if (itemOverlay) {
      itemOverlay.classList.remove('scraper-post-overlay');
    }

    return detail;
  } catch (err) {
    console.error(`[fetchScraperPostDetails] Error fetching details for post ${postId}:`, err);
    return null;
  }
}

// Function to show preview for a media element
function showPreviewForElement(mediaElement, forceVideoLoad = false, hidden = false) {
  // Ignore function if booruHoverPreview is frozen
  if (booruHoverPreview.classList.contains('frozen')) {
    return;
  }
  // Don't show preview if lightbox is open or any modal overlay is actually visible to the user
  if (lightboxModal && lightboxModal.classList.contains('active')) {
    return;
  }
  // Prevent preview if scrolling or scroll-block is active
  if (typeof isScrolling !== 'undefined' && (isScrolling || scrollBlockPreview) && ! isShiftHeld) {
    booruHoverPreview.classList.remove('active', 'frozen');
    pauseAllPreviewVideos()
    previewFrozen = false;
    return;
  }
  // check if user is hovering over a rating wrapper
  const ratingWrapper = mediaElement.parentElement.querySelector('.booru-rating-wrapper');
  if (ratingWrapper) {
    const ratingRect = ratingWrapper.getBoundingClientRect();
    if (lastMouseX >= ratingRect.left && lastMouseX <= ratingRect.right &&
        lastMouseY >= ratingRect.top && lastMouseY <= ratingRect.bottom) {
      booruHoverPreview.classList.remove('active');
      lastHoveredElement = null;
      pauseAllPreviewVideos();
      return;
    }
  }

  // Only block if overlay is visible AND its parent modal is active (open)
  const overlays = document.querySelectorAll('.modal-overlay');
  for (const overlay of overlays) {
    const style = window.getComputedStyle(overlay);
    const parentModal = overlay.closest('.modal');
    if (
      style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      style.opacity !== '0' &&
      style.pointerEvents !== 'none' &&
      parentModal && parentModal.style.display !== 'none'
    ) {
      return;
    }
  }
  
  if (!mediaElement) return;
  
  // For scraper posts, delay detail fetching to allow user to move away if they want
  const previewItem = mediaElement.closest('.booru-image-item');
  const postId = previewItem?.dataset.postId;
  const postSource = previewItem?.dataset.postSource;
  
  if (postId && postSource) {
    // Check if source is scraper type
    const sourceConfig = booruSourcesManager?.getSource(postSource);
    
    const metaTags = {};

    if (sourceConfig?.fields) {
      if (sourceConfig.fields.metaTagFields && sourceConfig.fields.metaTagFields.length > 0) {
        
        for (const metaField of sourceConfig.fields.metaTagFields) {
          const { title, type, color } = metaField;
          
          // Filter tags by type
          const tagInfo = mediaElement.dataset.tagInfo ? JSON.parse(mediaElement.dataset.tagInfo) : [];
          const tagsOfType = tagInfo
            .filter(item => item && item.type === type)
            .map(item => item.tag)
            .filter(tag => tag && tag.length > 0);
          
          if (tagsOfType.length > 0) {
            metaTags[title] = { tags: tagsOfType, color: color || '#64c43b' };
          }
        }
      }
    }
    
    // Log if we found any meta tags
    if (Object.keys(metaTags).length > 0) {
      setPreviewCustomMeta(booruPreviewCustomMeta, metaTags);
    } else {
      booruPreviewCustomMeta.innerHTML = '';
    }
    
    if (sourceConfig?.type === 'scraper') {
      // Don't fetch details if we're in the downloads gallery
      const isDownloadsGallery = booruGallery?.classList.contains('downloads-gallery');
      
      // For scraper posts, check if we need to fetch details (check if full details have been loaded)
      const needsDetailFetch = mediaElement._scraperDetailsLoaded !== true;
      const detailFetchInProgress = mediaElement._scraperDetailFetchInProgress === true;
      const timerAlreadyRunning = mediaElement._scraperDetailDelayTimer !== null && mediaElement._scraperDetailDelayTimer !== undefined;
      
      
      if (needsDetailFetch && !detailFetchInProgress && !timerAlreadyRunning && !isDownloadsGallery) {
        // Set up delayed detail fetch (only if timer isn't already running)
        // Use the same delay as high-quality loading (from hqHoverDelay setting, default 150ms for preview delay, or 400ms for quality delay)
        const scraperDetailDelay = window.hqHoverDelay ?? 400; // Default to 400ms like HQ quality load
        
        // Set up delayed detail fetch
        mediaElement._scraperDetailDelayTimer = setTimeout(() => {
          mediaElement._scraperDetailDelayTimer = null;
          
          // Guard: check if still hovering over the same element
          const elementsUnderCursor = document.elementsFromPoint(lastMouseX, lastMouseY);
          const currentHover = elementsUnderCursor.find(el => el === mediaElement);
          if (!currentHover) {
            // User moved away, cancel detail fetch
            return;
          }
          
          // Mark fetch as in progress to prevent duplicate fetches
          mediaElement._scraperDetailFetchInProgress = true;
          
          // Show loading state with spinner on download button and preview
          const galleryItem = mediaElement.closest('.booru-image-item');
          const downloadBtn = galleryItem?.querySelector('.booru-download-btn');
          let originalDownloadHTML = null;
          
          if (downloadBtn) {
            const currentBtnHtml = downloadBtn.innerHTML;
            if (currentBtnHtml.includes('fa-circle-notch')) {
              const isDownloaded = galleryItem?.dataset.downloaded === 'true';
              originalDownloadHTML = isDownloaded
                ? '<i class="fas fa-check"></i>'
                : '<i class="fas fa-download"></i>';
            } else {
              originalDownloadHTML = currentBtnHtml;
            }
            downloadBtn.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i>';
          }
          
          // Add loading spinner to preview
          let loadingOverlay = booruPreviewMediaContainer.querySelector('.preview-loading-overlay');
          if (!loadingOverlay) {
            loadingOverlay = document.createElement('div');
            loadingOverlay.className = 'preview-loading-overlay';
            loadingOverlay.innerHTML = `
              <svg class="preview-progress-circle" viewBox="0 0 100 100" width="45" height="45">
                <circle class="preview-progress-bg" cx="50" cy="50" r="42" />
                <circle class="preview-progress-fill" cx="50" cy="50" r="42" />
              </svg>
              <div class="preview-loading-percent">0%</div>
            `;
            booruPreviewMediaContainer.style.position = 'relative';
            booruPreviewMediaContainer.appendChild(loadingOverlay);
          }
          
          const imageLoader = galleryItem?.querySelector('.item-image-loader');
          if (imageLoader) {
            imageLoader.style.display = 'block';
          }
          
          // Fetch details in background
          fetchScraperPostDetails(postId, postSource, true).then((detailData) => {
            mediaElement._scraperDetailFetchInProgress = false;
            mediaElement._scraperDetailsLoaded = true;
            
            // Update mediaElement dataset with fetched details
            if (detailData) {
              if (detailData.tags && detailData.tags.general) {
                mediaElement.dataset.tags = detailData.tags.general.join(' ');
              }
              if (detailData.tags && (detailData.tags.artist || detailData.tags.artists)) {
                const artistList = detailData.tags.artist || detailData.tags.artists || [];
                const artistStr = Array.isArray(artistList) ? artistList.join(', ') : (artistList || 'Unknown');
                mediaElement.dataset.author = artistStr;
              }
              if (detailData.uploadDate) {
                mediaElement.dataset.createdAt = detailData.uploadDate;
              }
              if (detailData.detailImageUrl) {
                mediaElement.dataset.imageUrl = detailData.detailImageUrl;
              }
            }
            
            // Always start HQ loading after detail fetch completes, regardless of hover state
            
            // Verify user is still hovering
            const elementsUnderCursor = document.elementsFromPoint(lastMouseX, lastMouseY);
            const isStillHovering = elementsUnderCursor.some(el => el === mediaElement);
            
            if (isStillHovering) {
              // User hovering: display preview and trigger HQ load via showPreviewForElement
              showPreviewForElement(mediaElement, false, hidden);
            } else {
              // User moved away: update gallery data, but still trigger HQ load via showPreviewForElement
              // (showPreviewForElement has guards to prevent displaying preview if not hovering)
              const galleryItem = mediaElement.closest('.booru-image-item');
              if (detailData.tags && detailData.tags.general) {
                galleryItem.dataset.tags = detailData.tags.general.join(' ');
              }
              
              if (detailData.detailImageUrl) {
                const isNewVideo = detailData.detailImageUrl.toLowerCase().endsWith('.mp4') ||
                                 detailData.detailImageUrl.toLowerCase().endsWith('.webm') ||
                                 detailData.detailImageUrl.toLowerCase().endsWith('.mov');
                const isNewGif = detailData.detailImageUrl.toLowerCase().endsWith('.gif');
                
                galleryItem.classList.remove('file-type-image', 'file-type-gif', 'file-type-video');
                if (isNewVideo) {
                  galleryItem.classList.add('file-type-video');
                } else if (isNewGif) {
                  galleryItem.classList.add('file-type-gif');
                } else {
                  galleryItem.classList.add('file-type-image');
                }
              }
              
              if (detailData.tags && (detailData.tags.artist || detailData.tags.artists)) {
                const artistList = detailData.tags.artist || detailData.tags.artists || [];
                const artistStr = Array.isArray(artistList) ? artistList.join(', ') : (artistList || 'Unknown');
                galleryItem.dataset.artist = artistStr;
              }
              
              // Update tab cache
              try {
                const postId = mediaElement.closest('.booru-image-item')?.dataset.postId;
                const postSource = mediaElement.closest('.booru-image-item')?.dataset.postSource;
                if (window.booruTabs && window.activeTabId) {
                  const tab = window.booruTabs.find(t => t.id === window.activeTabId);
                  if (tab && Array.isArray(tab.booruPosts)) {
                    const post = tab.booruPosts.find(p => String(p.id) === String(postId) && String(p.source) === String(postSource));
                    if (post && detailData) {
                      if (detailData.detailImageUrl) post.imageUrl = detailData.detailImageUrl;
                      if (detailData.tags && detailData.tags.general) post.tags = detailData.tags.general;
                      if (detailData.tags && (detailData.tags.artist || detailData.tags.artists)) {
                        post.artists = detailData.tags.artist || detailData.tags.artists || [];
                      }
                      if (detailData.uploadDate) post.createdAt = detailData.uploadDate;
                      post._scraperDetailsLoaded = true;
                    }
                  }
                }
              } catch (e) { /* ignore */ }
              
              // Still trigger HQ loading even though user moved away
              showPreviewForElement(mediaElement, false, true);
            }
          }).catch((err) => {
            mediaElement._scraperDetailFetchInProgress = false;
            
            // On error, clean up the loading state (but don't reset button yet — let quality loading reset it when done)
            const overlay = booruPreviewMediaContainer.querySelector('.preview-loading-overlay');
            if (overlay) overlay.remove();
            if (imageLoader) {
              imageLoader.remove();
            }
          });
        }, scraperDetailDelay);
        
        return; // Don't show preview until after delay completes
      }
    }
  }
  
  if (!mediaElement.hasAttribute('data-tags')) return;
  // For legacy/local images, allow preview even if imageUrl is a relative path
  // (the rest of the preview logic will work as long as data attributes are set)
  if (previewFrozen && booruHoverPreview.classList.contains('active')) return;

  // Check if this is a video thumbnail
  const isVideo = mediaElement.dataset.isVideo === 'true';  

  if (!hidden) {
    booruPreviewMediaContainer.parentNode.classList.add('active');
  }

  // Set post id in metadata
  const galleryItem = mediaElement.closest('.booru-image-item');
  if (booruPreviewId) {
    const displayPostId = galleryItem?.dataset.postId || '';
    booruPreviewId.textContent = displayPostId;
  }
  if (booruPreviewSource) {
    const sourceName = galleryItem?.dataset.postSource || '';
    booruPreviewSource.textContent = sourceName;
  }
  if (booruPreviewSource.textContent === '') {
    booruPreviewSource.style.display = 'none';
  } else {
    booruPreviewSource.style.display = '';
  }

  // Ensure preview cache exists (keep recently previewed media to avoid re-fetch)
  window._previewCache = window._previewCache || new Map();
  window._previewLoadingSet = window._previewLoadingSet || new Set();

  // If preview is already showing this video, do nothing
  format_test: if (isVideo) {
    const currentVideo = booruPreviewMediaContainer.querySelector('video');
    const targetPostId = mediaElement.closest('.booru-image-item')?.dataset.postId;
    const targetPostSource = mediaElement.closest('.booru-image-item')?.dataset.postSource;

    if (currentVideo) {
      // Handle the promise returned by play() — ignore AbortError (element removed) so it doesn't pollute the console
      const previewContainer = document.querySelector('.booru-hover-preview');
      if (!hidden && previewContainer?.classList.contains('active')) {
        const _p = currentVideo.play();
        if (_p && typeof _p.catch === 'function') {
          _p.catch(err => {
            if (err && err.name === 'AbortError') return; // expected when element is removed mid-play
          });
        }
      }
    }

    // If the preview is already showing the same post (by postId + postSource), do nothing
    if (currentVideo && currentVideo.dataset.postId === targetPostId && currentVideo.dataset.postSource === targetPostSource) {
      break format_test; // already showing this post
    }

    const cachedPreview = targetPostId ? window._previewCache.get(targetPostId) : null;
    const previewAlreadyLoading = targetPostId && window._previewLoadingSet.has(targetPostId);

    const renderCachedPreview = () => {
      booruPreviewMediaContainer.innerHTML = '';
      booruPreviewMediaContainer.appendChild(cachedPreview.element);

      // Keep a loading overlay visible while the cached preview is still loading
      let overlay = booruPreviewMediaContainer.querySelector('.preview-loading-overlay');
      if (!overlay && cachedPreview.isLoading) {
        overlay = document.createElement('div');
        overlay.className = 'preview-loading-overlay';
        overlay.innerHTML = `
          <svg class="preview-progress-circle" viewBox="0 0 100 100" width="45" height="45">
            <circle class="preview-progress-bg" cx="50" cy="50" r="42"></circle>
            <circle class="preview-progress-fill" cx="50" cy="50" r="42"></circle>
          </svg>
          <div class="preview-loading-percent">0%</div>`;
        overlay.style.cssText = `
          position: absolute;
          top: 10px;
          right: 10px;
          width: 45px;
          height: 45px;
          display: flex;
          align-items: center;
          justify-content: center;
          background: rgba(0, 0, 0, 0.5);
          border-radius: 50%;
          color: var(--accent);
          font-size: 28px;
          z-index: 10;
        `;
        booruPreviewMediaContainer.style.position = 'relative';
        booruPreviewMediaContainer.appendChild(overlay);
      }
      if (overlay && !cachedPreview.isLoading) {
        overlay.remove();
      }

      const galleryItem = mediaElement.closest('.booru-image-item');
      const galleryLoader = galleryItem?.querySelector('.item-image-loader');
      if (galleryLoader) galleryLoader.style.display = cachedPreview.isLoading ? 'block' : 'none';
      if (cachedPreview.element.tagName === 'VIDEO') {
        const previewContainer = document.querySelector('.booru-hover-preview');
        if (!hidden && previewContainer?.classList.contains('active')) {
          cachedPreview.element.play().catch(err => {
            if (err && err.name !== 'AbortError') console.debug('booru preview video play rejected:', err);
          });
        }
      }
    };

    // If we already have a fully loaded cached preview for this post, use it
    if (cachedPreview?.isLoaded && cachedPreview.element) {
      renderCachedPreview();
      updatePreviewMetadata(mediaElement);
      if (!hidden) booruHoverPreview.classList.add('active');
      return;
    }

    // If this post's preview is already loading, check if we should use cached element
    // But ALWAYS show the thumbnail first while loading, don't skip rendering
    if (previewAlreadyLoading && cachedPreview?.element) {
      // Preview is loading - if it's a video, don't show it yet (it's not ready)
      // Only show the video once it's actually loaded, otherwise show thumbnail
      if (cachedPreview.element.tagName === 'VIDEO' && cachedPreview.isLoading) {
        // Video is still loading - DON'T start a new load, just show thumbnail and wait
        // Create a thumbnail img to display while video loads in background
        booruPreviewMediaContainer.innerHTML = '';
        const img = document.createElement('img');
        img.alt = 'Loading video...';
        img.dataset.postId = targetPostId;
        img.dataset.postSource = targetPostSource;
        const gallerySrc = mediaElement.currentSrc || mediaElement.src || mediaElement.dataset.resolvedThumbnailUrl || getImageUrl(mediaElement.dataset.thumbnailUrl || mediaElement.dataset.imageUrl);
        const isGif = mediaElement.dataset.isGif === 'true';
        if (isGif) {
          img.src = gallerySrc;
        } else {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = mediaElement.naturalWidth;
            canvas.height = mediaElement.naturalHeight;
            const ctx = canvas.getContext('2d');
            if (ctx && mediaElement.naturalWidth > 0 && mediaElement.naturalHeight > 0 && mediaElement.complete) {
              ctx.drawImage(mediaElement, 0, 0);
              img.src = canvas.toDataURL('image/jpeg', 0.92);
            } else {
              img.src = gallerySrc;
            }
          } catch (err) {
            img.src = gallerySrc;
          }
        }
        booruPreviewMediaContainer.appendChild(img);
        
        // Show loading overlay while video loads
        let loadingOverlay = booruPreviewMediaContainer.querySelector('.preview-loading-overlay');
        if (!loadingOverlay) {
          loadingOverlay = document.createElement('div');
          loadingOverlay.className = 'preview-loading-overlay';
          loadingOverlay.innerHTML = `
            <svg class="preview-progress-circle" viewBox="0 0 100 100" width="45" height="45">
              <circle class="preview-progress-bg" cx="50" cy="50" r="42" />
              <circle class="preview-progress-fill" cx="50" cy="50" r="42" />
            </svg>
            <div class="preview-loading-percent">0%</div>
          `;
          booruPreviewMediaContainer.style.position = 'relative';
          booruPreviewMediaContainer.appendChild(loadingOverlay);
        }
        
        updatePreviewMetadata(mediaElement);
        if (!hidden) booruHoverPreview.classList.add('active');
        return; // Don't start a new load, wait for the existing one
      } else {
        // For already-loaded videos or images, show the cached element
        if (cachedPreview.element.parentNode !== booruPreviewMediaContainer) {
          booruPreviewMediaContainer.innerHTML = '';
          booruPreviewMediaContainer.appendChild(cachedPreview.element);
        }
        updatePreviewMetadata(mediaElement);
        if (!hidden) booruHoverPreview.classList.add('active');
        return;
      }
    }

    const previewDelay = window.hqHoverDelay ?? 150;
    if (previewDelay > 0 && !forceVideoLoad && !mediaElement.dataset.previewLoading && !mediaElement._videoPreviewDelayTimer) {
      mediaElement._videoPreviewDelayTimer = setTimeout(() => {
        mediaElement._videoPreviewDelayTimer = null;
        if (!booruHoverPreview.classList.contains('active')) return;
        const elementsUnderCursor = document.elementsFromPoint(lastMouseX, lastMouseY);
        const currentHover = elementsUnderCursor.find(el => el === mediaElement);
        if (!currentHover) return;

        // Resume video load after delay
        showPreviewForElement(mediaElement, true, hidden);
      }, previewDelay);
      updatePreviewMetadata(mediaElement);
      if (!hidden) booruHoverPreview.classList.add('active');
      return;
    }

    if (!forceVideoLoad && mediaElement._videoPreviewDelayTimer) {
      updatePreviewMetadata(mediaElement);
      if (!hidden) booruHoverPreview.classList.add('active');
      return;
    }

    // Clear preview container for the new preview
    booruPreviewMediaContainer.innerHTML = '';

    // Show thumbnail image first, then load video
    const img = document.createElement('img');
    img.alt = 'Loading video...';
    img.dataset.postId = targetPostId;
    img.dataset.postSource = targetPostSource;
    
    // Use cached gallery image instead of forcing new fetch (except for GIFs - preserve animation)
    const gallerySrc = mediaElement.currentSrc || mediaElement.src || mediaElement.dataset.resolvedThumbnailUrl || getImageUrl(mediaElement.dataset.thumbnailUrl || mediaElement.dataset.imageUrl);
    const isGif = mediaElement.dataset.isGif === 'true';
    if (isGif) {
      // For GIFs, use the actual GIF source directly to preserve animation
      img.src = gallerySrc;
    } else if (gallerySrc && mediaElement.complete && mediaElement.naturalWidth > 0) {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = mediaElement.naturalWidth;
        canvas.height = mediaElement.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(mediaElement, 0, 0);
          img.src = canvas.toDataURL('image/jpeg', 0.92);
        } else {
          img.src = gallerySrc;
        }
      } catch (err) {
        img.src = gallerySrc;
      }
    } else {
      img.src = gallerySrc;
    }
    
    booruPreviewMediaContainer.appendChild(img);

    // Create preview loading overlay for videos (show loading indicator during HQ load)
    let loadingOverlay = booruPreviewMediaContainer.querySelector('.preview-loading-overlay');
    loadingOverlay = document.createElement('div');
    loadingOverlay.className = 'preview-loading-overlay';
    loadingOverlay.innerHTML = `
      <svg class="preview-progress-circle" viewBox="0 0 100 100" width="45" height="45">
        <circle class="preview-progress-bg" cx="50" cy="50" r="42" />
        <circle class="preview-progress-fill" cx="50" cy="50" r="42" />
      </svg>
      <div class="preview-loading-percent">0%</div>
    `;
    loadingOverlay.dataset.hqLoading = 'true';
    booruPreviewMediaContainer.style.position = 'relative';
    booruPreviewMediaContainer.appendChild(loadingOverlay);

    // Also show gallery item's loader + set download button spinner (if present)
    const galleryItem = mediaElement.closest('.booru-image-item');
    const galleryLoader = galleryItem?.querySelector('.item-image-loader');
    if (galleryLoader) galleryLoader.style.display = 'block';
    const downloadBtn = galleryItem?.querySelector('.booru-download-btn');
    const originalDownloadHTML = downloadBtn ? downloadBtn.innerHTML : null;
    if (downloadBtn) downloadBtn.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i>';

    // Mark this thumbnail as currently loading a preview to avoid duplicate fetches
    try { mediaElement.dataset.previewLoading = 'true'; } catch (e) { /* ignore */ }
    updateHqLoadingCounter(1);

    // Load actual video in background (create element and cache it immediately to prevent races)
    const video = document.createElement('video');
    const __ppid = mediaElement.closest('.booru-image-item')?.dataset.postId;
    window._previewCache.set(__ppid, { element: video, isLoading: true, isLoaded: false, lastUsed: Date.now() });
    if (__ppid) window._previewLoadingSet.add(__ppid);
    video.controls = true;
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    applyVideoVolume(video);
    // Prevent clicks inside native controls from bubbling to outer handlers (fix seeking)
    ['click','pointerdown','touchstart'].forEach(evt => video.addEventListener(evt, e => e.stopPropagation()));
    video.style.maxWidth = '100%';
    video.style.width = 'auto';
    video.style.height = 'auto';
    video.style.objectFit = 'contain';
    // Store post source and ID for middle-click handler
    video.dataset.postSource = mediaElement.closest('.booru-image-item')?.dataset.postSource;
    video.dataset.postId = mediaElement.closest('.booru-image-item')?.dataset.postId;
    
    // Set video src directly for streaming (don't fetch full video into memory)
    video.src = getImageUrl(mediaElement.dataset.imageUrl);

    // Add middle click handler to open post URL
    video.addEventListener('mousedown', (e) => {
      if (e.button === 1) {
        e.preventDefault();
        const postSource = video.dataset.postSource;
        const postId = video.dataset.postId;
        
        // Build post URL from source config
        const sourceConfig = booruSourcesManager?.getSource(postSource);
        let postUrl;
        if (sourceConfig && sourceConfig.artist && (sourceConfig.artist.postUrlPattern || sourceConfig.artist.urlPattern)) {
          const urlPattern = sourceConfig.artist.postUrlPattern || sourceConfig.artist.urlPattern;
          postUrl = urlPattern.startsWith('http')
            ? urlPattern.replace('{id}', postId)
            : sourceConfig.baseUrl + urlPattern.replace('{id}', postId);
        } else {
          postUrl = video.src;
        }
        window.open(postUrl, '_blank');
      }
    });

    // When video is loaded, replace the image with the video
    // Use 'loadeddata' instead of 'canplay' to ensure the first frame is ready for display
    video.addEventListener('loadeddata', () => {
      if (img.parentNode === booruPreviewMediaContainer) {
        // Normal path: thumbnail placeholder still showing — swap it out for the loaded video
        booruPreviewMediaContainer.removeChild(img);
        booruPreviewMediaContainer.appendChild(video);
        // get width and height in pixels of video
        const previewContainer = document.querySelector('.booru-hover-preview');
        if (!hidden && previewContainer?.classList.contains('active')) {
          video.play().catch(err => {
            if (err && err.name !== 'AbortError') console.debug('booru preview video play rejected:', err);
          });
        }
        // mark cache entry as loaded (video is live and in the container)
        try {
          const postId = mediaElement.closest('.booru-image-item')?.dataset.postId;
          const cached = window._previewCache.get(postId);
          if (cached) { cached.isLoading = false; cached.isLoaded = true; cached.lastUsed = Date.now(); }
          mediaElement.dataset.previewLoading = 'false';
          if (postId && window._previewLoadingSet) window._previewLoadingSet.delete(postId);
        } catch (e) { /* ignore */ }
      } else if (video.parentNode === booruPreviewMediaContainer) {
        // User hovered away and came back while loading — video was already inserted as the
        // in-progress element, so just start playing it and mark it as ready
        const previewContainer = document.querySelector('.booru-hover-preview');
        if (!hidden && previewContainer?.classList.contains('active')) {
          video.play().catch(err => {
            if (err && err.name !== 'AbortError') console.debug('booru preview video play rejected:', err);
          });
        }
        try {
          const postId = mediaElement.closest('.booru-image-item')?.dataset.postId;
          const cached = window._previewCache.get(postId);
          if (cached) { cached.isLoading = false; cached.isLoaded = true; cached.lastUsed = Date.now(); }
          mediaElement.dataset.previewLoading = 'false';
          if (postId && window._previewLoadingSet) window._previewLoadingSet.delete(postId);
        } catch (e) { /* ignore */ }
      } else {
        // User moved away and never came back — stop immediately to prevent background audio
        try { video.pause(); video.src = ''; } catch (e) {}
        // Remove from cache: the video element's src was cleared so it can't be reused
        try {
          const postId = mediaElement.closest('.booru-image-item')?.dataset.postId;
          if (postId) {
            window._previewCache.delete(postId);
            if (window._previewLoadingSet) window._previewLoadingSet.delete(postId);
          }
          mediaElement.dataset.previewLoading = 'false';
        } catch (e) { /* ignore */ }
      }
      // remove preview loading overlay and restore gallery download button
      updateHqLoadingCounter(-1);
      const overlay = booruPreviewMediaContainer.querySelector('.preview-loading-overlay');
      if (overlay) overlay.remove();
      if (galleryLoader) galleryLoader.remove();
      if (downloadBtn && originalDownloadHTML !== null) downloadBtn.innerHTML = originalDownloadHTML;
    }, { once: true });

    video.addEventListener('error', () => {
      try {
        const postId = mediaElement.closest('.booru-image-item')?.dataset.postId;
        const cached = window._previewCache.get(postId);
        if (cached) { cached.isLoading = false; cached.isLoaded = false; cached.lastUsed = Date.now(); }
        mediaElement.dataset.previewLoading = 'false';
        if (postId && window._previewLoadingSet) window._previewLoadingSet.delete(postId);
      } catch (e) { /* ignore */ }
      updateHqLoadingCounter(-1);
      const overlay = booruPreviewMediaContainer.querySelector('.preview-loading-overlay');
      if (overlay) overlay.remove();
      if (galleryLoader) galleryLoader.remove();
      if (downloadBtn && originalDownloadHTML !== null) downloadBtn.innerHTML = originalDownloadHTML;
    }, { once: true });
  } else {

    // Prevent duplicate image elements in preview
    const currentImg = booruPreviewMediaContainer.querySelector('img');
    const currentPostId = mediaElement.closest('.booru-image-item')?.dataset.postId;
    const currentPostSource = mediaElement.closest('.booru-image-item')?.dataset.postSource;
    const isSameImage = currentImg &&
      currentImg.dataset.postId === currentPostId &&
      currentImg.dataset.postSource === currentPostSource;
    if (isSameImage) {
      const resolvedImageUrl = getImageUrl(mediaElement.dataset.imageUrl);
      const hqPending = mediaElement.dataset.thumbnailUrl &&
        mediaElement.dataset.imageUrl !== mediaElement.dataset.thumbnailUrl &&
        mediaElement.dataset.highQualityLoaded !== 'true' &&
        !(mediaElement.dataset.currentQualityUrl && mediaElement.dataset.currentQualityUrl === resolvedImageUrl) &&
        mediaElement.dataset.highQualityLoading !== 'true';
      if (!hqPending) {
        // Already showing this image and HQ is done/in-progress, do not add again
        break format_test;
      }
      // fall through to re-trigger the HQ load using the existing preview img
    }
    if (!isSameImage) {
      booruPreviewMediaContainer.innerHTML = '';
    }
    const img = isSameImage ? currentImg : document.createElement('img');
    if (!isSameImage) {
      // Store post source and ID for middle-click handler
      img.dataset.postSource = mediaElement.closest('.booru-image-item')?.dataset.postSource;
      img.dataset.postId = mediaElement.closest('.booru-image-item')?.dataset.postId;
      img.alt = 'Preview';

      const gallerySrc = mediaElement.currentSrc || mediaElement.src || mediaElement.dataset.resolvedThumbnailUrl || getImageUrl(mediaElement.dataset.thumbnailUrl || mediaElement.dataset.imageUrl);
      // For GIFs, use the actual GIF source directly to preserve animation
      const isGif = mediaElement.dataset.isGif === 'true';
      if (isGif) {
        img.src = gallerySrc;
      } else {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = mediaElement.naturalWidth;
          canvas.height = mediaElement.naturalHeight;
          const ctx = canvas.getContext('2d');
          if (ctx && mediaElement.naturalWidth > 0 && mediaElement.naturalHeight > 0 && mediaElement.complete) {
            ctx.drawImage(mediaElement, 0, 0);
            img.src = canvas.toDataURL('image/jpeg', 0.92);
          } else {
            img.src = gallerySrc;
          }
        } catch (err) {
          img.src = gallerySrc;
        }
      }

      // Normalize preview styling to fit the hover container
      img.style.maxWidth = '100%';
      img.style.width = '100%';
      img.style.height = '100%';
      img.style.objectFit = 'contain';

      // Check if gallery image already has a high-quality version loaded
      if (mediaElement.dataset.currentQualityUrl) {
        img.src = mediaElement.dataset.currentQualityUrl;
        img.alt = 'Preview (High Quality)';
      } else if (mediaElement.dataset.highQualityLoaded === 'true' && mediaElement.dataset.highQualityUrl) {
        img.src = mediaElement.dataset.highQualityUrl;
        img.alt = 'Preview (High Quality)';

        // Add error handler as fallback if blob URL fails
        img.addEventListener('error', () => {
          img.src = getImageUrl(mediaElement.dataset.imageUrl);
        }, { once: true });
      } else {
        // if gallery image itself is already high quality but we haven't recorded it yet,
        // capture it so subsequent hovers will be instantaneous
        if (!mediaElement.dataset.currentQualityUrl && showHighQualityGallery) {
          mediaElement.dataset.currentQualityUrl = getImageUrl(mediaElement.dataset.imageUrl);
        }
      }
    }

    // Load high quality in background and swap when ready
    if (mediaElement.dataset.thumbnailUrl && mediaElement.dataset.imageUrl !== mediaElement.dataset.thumbnailUrl) {
      if (mediaElement.dataset.highQualityLoaded === 'true' && mediaElement.dataset.highQualityUrl) {
        // High quality already loaded and we've set it above, nothing more to do
      } else if (mediaElement.dataset.currentQualityUrl && mediaElement.dataset.currentQualityUrl === getImageUrl(mediaElement.dataset.imageUrl)) {
        // High quality already loaded via quality toggle, nothing more to do
      } else if (mediaElement.dataset.highQualityLoading !== 'true') {
        // Cancel any previously scheduled timer for this element (mousemove fires rapidly)
        if (mediaElement._hqDelayTimer) {
          clearTimeout(mediaElement._hqDelayTimer);
          mediaElement._hqDelayTimer = null;
        }
        // Start loading high quality after 400ms hover delay (or immediately if skipping delay)
        const hqDelay = window.hqHoverDelay ?? 400;
        mediaElement._hqDelayTimer = setTimeout(() => {
          mediaElement._hqDelayTimer = null;
          // Guard: another call may have already started the load
          if (mediaElement.dataset.highQualityLoading === 'true' || mediaElement.dataset.highQualityLoaded === 'true') return;
          // Check if still hovering over the same element (unless hidden mode, which means load anyway)
          if (!hidden) {
            const elementsUnderCursor = document.elementsFromPoint(lastMouseX, lastMouseY);
            const currentHover = elementsUnderCursor.find(el => el === mediaElement);
            if (!currentHover) {
              // User moved away, cancel high quality load
              return;
            }
          }
          
          mediaElement.dataset.highQualityLoading = 'true';
          
          // Add loading spinner to preview
          let loadingOverlay = booruPreviewMediaContainer.querySelector('.preview-loading-overlay');
          if (!loadingOverlay) {
            loadingOverlay = document.createElement('div');
            loadingOverlay.className = 'preview-loading-overlay';
            // Create SVG circular progress bar
            loadingOverlay.innerHTML = `
              <svg class="preview-progress-circle" viewBox="0 0 100 100" width="45" height="45">
                <circle class="preview-progress-bg" cx="50" cy="50" r="42" />
                <circle class="preview-progress-fill" cx="50" cy="50" r="42" />
              </svg>
              <div class="preview-loading-percent">0%</div>
            `;
            booruPreviewMediaContainer.style.position = 'relative';
            booruPreviewMediaContainer.appendChild(loadingOverlay);
          }
          
          // Add loading spinner to download button if gallery item exists
          const galleryItem = mediaElement.closest('.booru-image-item');
          const downloadBtn = galleryItem?.querySelector('.booru-download-btn');
          
          // Capture original HTML — if the button is already showing a spinner (e.g., because
          // the gallery quality toggle is mid-load), derive the correct restore target from the
          // item's downloaded state rather than blindly capturing the transient spinner.
          let originalDownloadHTML = null;
          if (downloadBtn) {
            const currentBtnHtml = downloadBtn.innerHTML;
            if (currentBtnHtml.includes('fa-circle-notch')) {
              const isDownloaded = galleryItem?.dataset.downloaded === 'true';
              originalDownloadHTML = isDownloaded
                ? '<i class="fas fa-check"></i>'
                : '<i class="fas fa-download"></i>';
            } else {
              originalDownloadHTML = currentBtnHtml;
            }
            downloadBtn.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i>';
          }
          galleryItem.querySelector('.item-image-loader')?.remove();
          
          // Enqueue HQ load task to unified download queue for concurrency management
          const hqLoadTask = async () => {
            let taskId = `hq-${mediaElement.dataset.postId || Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
            let contentLength = 0;
            let hasInitializedProgress = false;
            
            try {
              const highQualityUrl = mediaElement.dataset.imageUrl;
              // Skip HEAD probe for hover preview loads to avoid double-fetching the same URL
              // (once via /api/proxy-fetch for Content-Length, again via /proxy-image for actual data)
              // Progress tracking is optional; performance matters more for hover previews
              
              // Store the proxied high-quality URL for future preview reuse.
              // This avoids reloading the raw source URL again on subsequent hovers.
              mediaElement.dataset.highQualityUrl = getImageUrl(highQualityUrl);
              
              // Capture the gallery post ID and source so we can verify it matches the preview
              const galleryItem = mediaElement.closest('.booru-image-item');
              const targetPostId = galleryItem?.dataset.postId;
              const targetPostSource = galleryItem?.dataset.postSource;
              
              // Load image ONCE for both preview and gallery display
              try {
                // Check if we already have a valid cached blob URL for this post
                const cachedBlobUrl = mediaElement.dataset.highQualityUrl;
                const isValidBlobUrl = typeof cachedBlobUrl === 'string' && cachedBlobUrl.startsWith('blob:');
                
                let blobUrl;
                if (isValidBlobUrl && mediaElement.dataset.highQualityLoaded === 'true') {
                  // Already loaded, reuse the cached blob URL
                  blobUrl = cachedBlobUrl;
                } else {
                  // Not cached or not loaded yet, fetch the image
                  const imageUrl = getImageUrl(mediaElement.dataset.imageUrl);
                  
                  // Safety check: if imageUrl is a blob URL, it can't be fetched - skip loading
                  if (typeof imageUrl === 'string' && imageUrl.startsWith('blob:')) {
                    throw new Error('Image URL is a blob URL - cannot fetch. This may indicate a data corruption issue.');
                  }
                  
                  const imageLoadResult = await loadImageWithProgress(imageUrl, (percentage, _status, totalBytes) => {
                    // totalBytes is provided on the first callback when available
                    if (contentLength === 0 && totalBytes > 0) {
                      contentLength = totalBytes;
                    }
                    
                    // Initialize progress tracking when we know total bytes
                    if (!hasInitializedProgress && contentLength > 0) {
                      updateHqLoadingCounter(1, taskId, null, contentLength);
                      hasInitializedProgress = true;
                    }
                    
                    const progressPercent = Math.max(0, Math.min(100, Number(percentage) || 0));
                    const loadedBytes = contentLength > 0
                      ? Math.round((contentLength * progressPercent) / 100)
                      : 0;
                    const remainingBytes = contentLength > 0
                      ? Math.max(0, contentLength - loadedBytes)
                      : 0;
                    
                    // Update remaining bytes in real-time and refresh counter display
                    if (hasInitializedProgress) {
                      updateHqLoadingCounter(0, taskId, remainingBytes);
                    }
                    
                    // Store progress data in mediaElement.dataset for download handler to read
                    mediaElement.dataset.hqLoadProgress = String(Math.round(progressPercent));
                    mediaElement.dataset.hqLoadedBytes = String(loadedBytes);
                    mediaElement.dataset.hqTotalBytes = String(contentLength);
                    
                    // Also update preview overlay with progress percentage - ONLY if this post matches the current preview
                    const overlay = booruPreviewMediaContainer?.querySelector('.preview-loading-overlay');
                    if (overlay) {
                      // Check if preview is showing this same post
                      const previewImg = booruPreviewMediaContainer?.querySelector('img');
                      const previewVideo = booruPreviewMediaContainer?.querySelector('video');
                      const previewElement = previewImg || previewVideo;
                      
                      // Only update overlay if preview is showing this post
                      if (previewElement && previewElement.dataset.postId === targetPostId && previewElement.dataset.postSource === targetPostSource) {
                        // Update percentage text
                        let percentDiv = overlay.querySelector('.preview-loading-percent');
                        if (!percentDiv) {
                          percentDiv = document.createElement('div');
                          percentDiv.className = 'preview-loading-percent';
                          overlay.appendChild(percentDiv);
                        }
                        percentDiv.textContent = `${Math.round(progressPercent)}%`;
                        
                        // Update circular progress bar
                        const progressCircle = overlay.querySelector('.preview-progress-fill');
                        if (progressCircle) {
                          const circumference = 2 * Math.PI * 42; // radius = 42
                          const strokeDashoffset = circumference * (1 - progressPercent / 100);
                          progressCircle.style.strokeDashoffset = strokeDashoffset;
                          
                          // Smooth color gradient: Red -> Orange -> Green
                          // Failure (red): hsl(0, 100%, 50%)
                          // Warning (orange): hsl(39, 100%, 42%)
                          // Success (green): hsl(120, 75%, 50%)
                          let hue, saturation, lightness;
                          
                          if (progressPercent <= 50) {
                            // 0-50%: Red to Orange
                            const t = progressPercent / 50;
                            hue = 0 + t * 39;
                            saturation = 100;
                            lightness = 50 - t * 8;
                          } else {
                            // 50-100%: Orange to Green
                            const t = (progressPercent - 50) / 50;
                            hue = 39 + t * 81;
                            saturation = 100 - t * 25;
                            lightness = 42 + t * 8;
                          }
                          
                          const color = `hsl(${hue}, ${saturation}%, ${lightness}%)`;
                          progressCircle.style.stroke = color;
                        }
                      }
                    }
                  });
                  
                  // Extract blob from result
                  const blob = imageLoadResult?.blob || imageLoadResult;
                  
                  // Convert blob to object URL (single conversion for both uses)
                  blobUrl = URL.createObjectURL(blob);
                  
                  // Store the blob in _postBlobCache for download reuse (prevents re-downloading HQ from web)
                  const galleryPostId = mediaElement.closest('.booru-image-item')?.dataset.postId;
                  if (galleryPostId && blob && typeof blob.size === 'number') {
                    if (!window._postBlobCache) window._postBlobCache = new Map();
                    window._postBlobCache.set(String(galleryPostId), blob);
                  }
                }
                
                // Register this blob URL with the current tab for memory management
                if (typeof window.activeTabId !== 'undefined' && window.activeTabId) {
                  registerTabHQCache(window.activeTabId, blobUrl);
                }
                
                // Update loading overlay with progress instead of removing it
                const overlay = booruPreviewMediaContainer.querySelector('.preview-loading-overlay');
                if (overlay) {
                  // Only update overlay if preview is showing this post
                  const previewImg = booruPreviewMediaContainer?.querySelector('img');
                  const previewVideo = booruPreviewMediaContainer?.querySelector('video');
                  const previewElement = previewImg || previewVideo;
                  
                  if (previewElement && previewElement.dataset.postId === targetPostId && previewElement.dataset.postSource === targetPostSource) {
                    // Keep overlay visible and show 100% completion
                    let percentDiv = overlay.querySelector('.preview-loading-percent');
                    if (!percentDiv) {
                      percentDiv = document.createElement('div');
                      percentDiv.className = 'preview-loading-percent';
                      overlay.appendChild(percentDiv);
                    }
                    percentDiv.textContent = '100%';
                    overlay.dataset.hqLoading = 'true'; // Mark that HQ is loading
                  }
                }
                
                // Restore download button
                const currentGalleryItem = mediaElement.closest('.booru-image-item');
                const currentDownloadBtn = currentGalleryItem?.querySelector('.booru-download-btn');
                if (currentDownloadBtn && originalDownloadHTML !== null) {
                  currentDownloadBtn.innerHTML = originalDownloadHTML;
                }
                
                // Update gallery element with the same blob URL
                // Remove any existing error display from the parent container
                const errorDiv = mediaElement.parentElement?.querySelector('div[style*="background: var(--bg-darkest)"]');
                if (errorDiv) {
                  errorDiv.remove();
                }
                
                // Remove loaded class to allow new load event
                mediaElement.classList.remove('loaded');
                
                // Add load handler for gallery element to restore button when background load completes
                mediaElement.addEventListener('load', () => {
                  mediaElement.classList.add('loaded');
                  _hqBytesRemaining.delete(taskId);
                  _hqTotalBytes = 0;
                  _hqBytesRemaining.forEach(bytes => {
                    _hqTotalBytes += bytes;
                  });
                  updateHqLoadingCounter(-1, taskId);
                  // Restore download button when gallery image loads
                  const currentGalleryItem = mediaElement.closest('.booru-image-item');
                  const currentDownloadBtn = currentGalleryItem?.querySelector('.booru-download-btn');
                  if (currentDownloadBtn && originalDownloadHTML !== null) {
                    currentDownloadBtn.innerHTML = originalDownloadHTML;
                  }
                  mediaElement.dataset.highQualityLoaded = 'true';
                  delete mediaElement.dataset.highQualityLoading;
                  // Store the blob URL in dataset so it persists for future previews
                  mediaElement.dataset.highQualityUrl = blobUrl;
                  if (!mediaElement.dataset.currentQualityUrl) {
                    mediaElement.dataset.currentQualityUrl = blobUrl;
                  }
                  
                  // Cache the HQ image data in tab-specific map
                  if (window._tabHQCacheMap) {
                    if (!window._tabHQCacheMap.has(window.activeTabId)) {
                      window._tabHQCacheMap.set(window.activeTabId, new Set());
                    }
                    window._tabHQCacheMap.get(window.activeTabId).add(blobUrl);
                  }
                  
                  // Check if preview is currently showing this same post and update it
                  const galleryPostId = currentGalleryItem?.dataset.postId;
                  
                  
                  const previewImg = booruPreviewMediaContainer?.querySelector('img');
                  const previewVideo = booruPreviewMediaContainer?.querySelector('video');
                  const previewElement = previewImg || previewVideo;
                  
                  if (previewElement && previewElement.dataset.postId === galleryPostId) {
                    // Update preview media with HQ blob URL, regardless of whether preview is currently active
                    previewElement.src = blobUrl;
                    
                    // Only remove overlay if it's for this same post
                    const overlay = booruPreviewMediaContainer?.querySelector('.preview-loading-overlay');
                    if (overlay && overlay.dataset.hqLoading === 'true') {
                      overlay.remove();
                    }
                  }
                }, { once: true });
                
                // Add error handler for gallery element
                mediaElement.addEventListener('error', () => {
                  mediaElement.classList.add('loaded');
                  _hqBytesRemaining.delete(taskId);
                  _hqTotalBytes = 0;
                  _hqBytesRemaining.forEach(bytes => {
                    _hqTotalBytes += bytes;
                  });
                  updateHqLoadingCounter(-1, taskId);
                  const loader = mediaElement.parentElement?.querySelector('.item-image-loader');
                  if (loader) loader.remove();
                  // Restore download button on error
                  const currentGalleryItem = mediaElement.closest('.booru-image-item');
                  const currentDownloadBtn = currentGalleryItem?.querySelector('.booru-download-btn');
                  if (currentDownloadBtn && originalDownloadHTML !== null) {
                    currentDownloadBtn.innerHTML = originalDownloadHTML;
                  }
                  // Remove loading overlay on error only if it's for this same post
                  const previewImg = booruPreviewMediaContainer?.querySelector('img');
                  const previewVideo = booruPreviewMediaContainer?.querySelector('video');
                  const previewElement = previewImg || previewVideo;
                  const galleryPostId = currentGalleryItem?.dataset.postId;
                  
                  if (previewElement && previewElement.dataset.postId === galleryPostId) {
                    const overlay = booruPreviewMediaContainer?.querySelector('.preview-loading-overlay');
                    if (overlay && overlay.dataset.hqLoading === 'true') {
                      overlay.remove();
                    }
                  }
                  delete mediaElement.dataset.highQualityLoading;
                }, { once: true });
                
                // Set the blob URL as source for gallery display
                // For GIFs, extract first frame if animation is disabled
                const isGif = mediaElement.dataset.isGif === 'true';
                if (isGif && !animateGifs) {
                  // Extract first frame of GIF from blob URL and use as static image
                  const img = new Image();
                  img.onload = () => {
                    try {
                      const canvas = document.createElement('canvas');
                      canvas.width = img.width;
                      canvas.height = img.height;
                      const ctx = canvas.getContext('2d');
                      ctx.drawImage(img, 0, 0);
                      canvas.toBlob((staticBlob) => {
                        const staticBlobUrl = URL.createObjectURL(staticBlob);
                        mediaElement.src = staticBlobUrl;
                        if (!mediaElement.dataset.staticFrameUrl) {
                          mediaElement.dataset.staticFrameUrl = staticBlobUrl;
                        }
                      }, 'image/png');
                    } catch (err) {
                      console.error('Failed to extract GIF first frame:', err);
                      mediaElement.src = blobUrl;
                    }
                  };
                  img.onerror = () => {
                    console.error('Failed to load GIF for first frame extraction');
                    mediaElement.src = blobUrl;
                  };
                  img.src = blobUrl;
                } else {
                  mediaElement.src = blobUrl;
                }
                
                // Mark HQ loading as complete
                mediaElement.dataset.highQualityLoaded = 'true';
                delete mediaElement.dataset.highQualityLoading;
              } catch (err) {
                console.error('[HQ Preview Load] Failed to load gallery image with progress:', err);
                // Remove any existing error display
                const errorDiv = mediaElement.parentElement?.querySelector('div[style*="background: var(--bg-darkest)"]');
                if (errorDiv) {
                  errorDiv.remove();
                }
                _hqBytesRemaining.delete(taskId);
                _hqTotalBytes = 0;
                _hqBytesRemaining.forEach(bytes => {
                  _hqTotalBytes += bytes;
                });
                updateHqLoadingCounter(-1, taskId);
                const loader = mediaElement.parentElement?.querySelector('.item-image-loader');
                if (loader) loader.remove();
                const currentGalleryItem = mediaElement.closest('.booru-image-item');
                const currentDownloadBtn = currentGalleryItem?.querySelector('.booru-download-btn');
                if (currentDownloadBtn && originalDownloadHTML !== null) {
                  currentDownloadBtn.innerHTML = originalDownloadHTML;
                }
              }
              
              // --- Update tab cache with new quality ---
              try {
                const postId = mediaElement.closest('.booru-image-item')?.dataset.postId;
                const postSource = mediaElement.closest('.booru-image-item')?.dataset.postSource;
                if (window.booruTabs && window.activeTabId) {
                  const tab = window.booruTabs.find(t => t.id === window.activeTabId);
                  if (tab && Array.isArray(tab.booruPosts)) {
                    const post = tab.booruPosts.find(p => String(p.id) === String(postId) && String(p.source) === String(postSource));
                    if (post) {
                      post.imageUrl = mediaElement.src;
                      post.currentQualityUrl = mediaElement.src;
                    }
                  }
                }
              } catch (e) { /* ignore */ }
            } catch (err) {
              console.error('Error during hover HQ loading setup:', err);
              // Remove loading indicator on error
              const overlay = booruPreviewMediaContainer.querySelector('.preview-loading-overlay');
              if (overlay) overlay.remove();
              // Restore download button on error - re-query to get fresh reference
              const currentGalleryItem = mediaElement.closest('.booru-image-item');
              const currentDownloadBtn = currentGalleryItem?.querySelector('.booru-download-btn');
              if (currentDownloadBtn && originalDownloadHTML !== null) {
                currentDownloadBtn.innerHTML = originalDownloadHTML;
              }
              delete mediaElement.dataset.highQualityLoading;
              _hqBytesRemaining.delete(taskId);
              _hqTotalBytes = 0;
              _hqBytesRemaining.forEach(bytes => {
                _hqTotalBytes += bytes;
              });
              updateHqLoadingCounter(-1, taskId);
            }
          };
          
          // Mark as HQ load task and enqueue to unified download queue
          hqLoadTask._isHQLoad = true;
          downloadQueue.enqueue(hqLoadTask).catch(err => {
            console.error('Queued high quality hover load failed:', err);
          });
        }, hqDelay); // use calculated delay (0 if skipping delay after detail fetch, 400ms otherwise)
      }
      // If already loading, keep thumbnail for now
    }
    if (!isSameImage) {
      // Add middle click handler to open post URL
      img.addEventListener('mousedown', (e) => {
        if (e.button === 1) {
          e.preventDefault();
          const postSource = img.dataset.postSource;
          const postId = img.dataset.postId;
          
          // Build post URL from source config
          const sourceConfig = booruSourcesManager?.getSource(postSource);
          let postUrl;
          if (sourceConfig && sourceConfig.artist && (sourceConfig.artist.postUrlPattern || sourceConfig.artist.urlPattern)) {
            const urlPattern = sourceConfig.artist.postUrlPattern || sourceConfig.artist.urlPattern;
            postUrl = urlPattern.startsWith('http')
              ? urlPattern.replace('{id}', postId)
              : sourceConfig.baseUrl + urlPattern.replace('{id}', postId);
          } else {
            postUrl = img.src;
          }
          window.open(postUrl, '_blank');
        }
      });
      booruPreviewMediaContainer.appendChild(img);
      
      // If HQ is currently loading, recreate the overlay so the user can see the progress
      if (mediaElement.dataset.highQualityLoading === 'true') {
        let overlay = booruPreviewMediaContainer.querySelector('.preview-loading-overlay');
        if (!overlay) {
          overlay = document.createElement('div');
          overlay.className = 'preview-loading-overlay';
          overlay.innerHTML = `
            <svg class="preview-progress-circle" viewBox="0 0 100 100" width="45" height="45">
              <circle class="preview-progress-bg" cx="50" cy="50" r="42"></circle>
              <circle class="preview-progress-fill" cx="50" cy="50" r="42"></circle>
            </svg>
            <div class="preview-loading-percent">0%</div>`;
          overlay.dataset.hqLoading = 'true';
          booruPreviewMediaContainer.appendChild(overlay);
        }
      }
    }
  }
  
  // Verify user is still hovering over this element before displaying details
  const elementsUnderCursor = document.elementsFromPoint(lastMouseX, lastMouseY);
  const isStillHovering = elementsUnderCursor.some(el => el === mediaElement);
  if (!isStillHovering) {
    // User has moved away from this element, don't display preview
    return;
  }
  
  // Update preview metadata (tags, author, date) for both video and image previews
  updatePreviewMetadata(mediaElement);
  
  if (!hidden) {
    booruHoverPreview.classList.add('active');
  }
  const previewPostId = mediaElement.closest('.booru-image-item')?.dataset.postId;
  const previewPostSource = mediaElement.closest('.booru-image-item')?.dataset.postSource;
  autoClickUnknownPreviewAuthor(previewPostId, previewPostSource);
}


const galleryWrapper = document.getElementById('gallery-wrapper');

// Set up event listeners for gallery
if (galleryWrapper) {
  // Helper to block preview during/after scroll
  function blockPreviewDuringScroll() {
    isScrolling = true;
    scrollBlockPreview = true;
    booruHoverPreview.classList.remove('active', 'frozen');
    previewFrozen = false;
    pauseAllPreviewVideos();
    if (scrollBlockTimer) clearTimeout(scrollBlockTimer);
    scrollBlockTimer = setTimeout(() => {
      isScrolling = false;
      // Block preview for a short time after scroll ends
      setTimeout(() => { scrollBlockPreview = false; }, 200);
    }, 150);
  }

  // Listen for scroll events on gallery and window
  galleryWrapper.addEventListener('scroll', blockPreviewDuringScroll, { passive: true });
  window.addEventListener('scroll', blockPreviewDuringScroll, { passive: true });
  galleryWrapper.addEventListener('wheel', blockPreviewDuringScroll, { passive: true });
  window.addEventListener('wheel', blockPreviewDuringScroll, { passive: true });
  galleryWrapper.addEventListener('touchmove', blockPreviewDuringScroll, { passive: true });
  window.addEventListener('touchmove', blockPreviewDuringScroll, { passive: true });
  // Optionally: pointer events for scrollbar drag
  galleryWrapper.addEventListener('pointerdown', blockPreviewDuringScroll, { passive: true });
  galleryWrapper.addEventListener('pointerup', blockPreviewDuringScroll, { passive: true });
  let lastHoveredElement = null;
  let mouseoverThrottle = null;
  
  galleryWrapper.addEventListener('mouseover', (e) => {
    const mediaElement = e.target.closest('.booru-image-item img, .booru-image-item video');
    
    // Skip if same element or throttled
    if (mediaElement === lastHoveredElement) return;
    if (mouseoverThrottle) return;
    
    if (mediaElement && mediaElement.hasAttribute('data-tags') && mediaElement.classList.contains('loaded')) {
      lastHoveredElement = mediaElement;
      mouseoverThrottle = setTimeout(() => {
        mouseoverThrottle = null;
      }, 100); // 100ms throttle for better performance
      
      showPreviewForElement(mediaElement);
    }
  });
  
  galleryWrapper.addEventListener('mouseout', (e) => {
    const mediaElement = e.target.closest('.booru-image-item img, .booru-image-item video');
    if (mediaElement) {
      // Only hide if not frozen, but always reset lastHoveredElement
      lastHoveredElement = null;
      if (mediaElement._videoPreviewDelayTimer) {
        clearTimeout(mediaElement._videoPreviewDelayTimer);
        mediaElement._videoPreviewDelayTimer = null;
      }
      if (!previewFrozen) {
        booruHoverPreview.classList.remove('active');
        pauseAllPreviewVideos();
      }
    }
  });
  
  galleryWrapper.addEventListener('mousemove', (e) => {
    // Check if mouse is over an image
    const mediaElement = e.target.closest('.booru-image-item img, .booru-image-item video');
    
    // Check if mouse is over rating wrapper
    const ratingWrapper = e.target.closest('.booru-rating-wrapper');
    
    // Hide preview if not over an image, not frozen, or if hovering over rating wrapper
    if ((!mediaElement || ratingWrapper) && !previewFrozen && booruHoverPreview.classList.contains('active')) {
      booruHoverPreview.classList.remove('active');
      lastHoveredElement = null;
      pauseAllPreviewVideos();
      return;
    }
    
    if (booruHoverPreview.classList.contains('active') && !previewFrozen) {
      const offset = 30;
      const viewportPadding = 10;
      const previewRect = booruHoverPreview.getBoundingClientRect();

      const validPositions = ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'centered'];
      const preferredPosition = validPositions.includes(window.booruHoverPreviewPosition)
        ? window.booruHoverPreviewPosition
        : 'top-left';

      let x = e.clientX - previewRect.width - offset;
      let y = e.clientY - previewRect.height - offset;

      if (preferredPosition === 'top-right') {
        x = e.clientX + offset;
        y = e.clientY - previewRect.height - offset;
      } else if (preferredPosition === 'bottom-left') {
        x = e.clientX - previewRect.width - offset;
        y = e.clientY + offset;
      } else if (preferredPosition === 'bottom-right') {
        x = e.clientX + offset;
        y = e.clientY + offset;
      } else if (preferredPosition === 'centered') {
        x = e.clientX - (previewRect.width / 2);
        y = e.clientY - (previewRect.height / 2);
      }

      x = Math.max(viewportPadding, Math.min(x, window.innerWidth - previewRect.width - viewportPadding));
      y = Math.max(viewportPadding, Math.min(y, window.innerHeight - previewRect.height - viewportPadding));
      
      booruHoverPreview.style.left = x + 'px';
      booruHoverPreview.style.top = y + 'px';
    }
  });
  
  // Handle wheel scrolling on preview to scroll tags instead of page (only when frozen)
  booruHoverPreview.addEventListener('wheel', (e) => {
    // Always prevent propagation to window scroll handlers
    e.stopPropagation();
    
    // Throttle wheel event to prevent laggy smooth scroll
    if (!booruHoverPreview._tagsScrollThrottle) booruHoverPreview._tagsScrollThrottle = false;
    if (previewFrozen && !booruHoverPreview._tagsScrollThrottle) {
      booruHoverPreview._tagsScrollThrottle = true;
      const tagsContainer = booruPreviewTags;
      if (tagsContainer) {
        // Only prevent default scrolling if the tags container has a scrollbar
        const hasScrollbar = tagsContainer.scrollHeight > tagsContainer.clientHeight;
        if (hasScrollbar) {
          e.preventDefault();
          tagsContainer.scrollBy({ top: e.deltaY, behavior: 'smooth' });
        }
      }
      setTimeout(() => { booruHoverPreview._tagsScrollThrottle = false; }, 50);
    } else if (previewFrozen) {
      e.preventDefault(); // Prevent stacking even if throttled
    }
  }, { passive: false });
}

function togglePreviewTagSelection(tag) {
  if (!searchFilterInput) return;

  const currentTags = searchFilterInput.value.trim().split(/\s+/).filter(t => t.length > 0);
  const tagLower = tag.toLowerCase();
  const tagIndex = currentTags.findIndex(t => t.toLowerCase() === tagLower);

  if (tagIndex !== -1) {
    currentTags.splice(tagIndex, 1);
  } else {
    currentTags.push(tag);
  }

  searchFilterInput.value = currentTags.join(' ');

  // Dispatch 'input' event so search is triggered
  searchFilterInput.dispatchEvent(new Event('input', { bubbles: true }));

  if (previewFrozen) {
    tagsChangedWhileFrozen = true;
  }

  updatePreviewTagHighlighting();
}

function togglePreviewMiddleTagSelection(tag) {
  const tagKey = tag.toLowerCase();

  if (previewMiddleClickedTags.has(tagKey)) {
    previewMiddleClickedTags.delete(tagKey);
  } else {
    previewMiddleClickedTags.add(tagKey);
  }

  updatePreviewTagHighlighting();
}

// Toggle tag in search input
function toggleTagInSearch(tag) {
  togglePreviewTagSelection(tag);
}

function commitPreviewFrozenTagChanges() {
  if (previewMiddleClickedTags.size === 0) return;

  const tagsForNewTab = Array.from(previewMiddleClickedTags).join(' ');
  previewMiddleClickedTags.clear();

  if (!tagsForNewTab.trim()) return;

  if (typeof createNewBooruTab === 'function') {
    try {
      createNewBooruTab(tagsForNewTab, false, tagsForNewTab);
    } catch (err) {
      showToast('Failed to create new tab for selected tags: ' + err.message, 'error');
    }
  }
}

// Update tag highlighting in active preview
function updatePreviewTagHighlighting() {
  if (!booruHoverPreview.classList.contains('active')) return;
  
  const rawSearchTags = searchFilterInput ? searchFilterInput.value.trim() : '';
  const { searchTagsArray } = parseTagsAndBlacklist(rawSearchTags);
  const searchTagsLower = searchTagsArray ? searchTagsArray.map(t => t.toLowerCase()) : [];
  
  const tagSpans = booruPreviewTags.querySelectorAll('.booru-tag');
  tagSpans.forEach(tagSpan => {
    const tagText = tagSpan.textContent.toLowerCase();
    const tagKey = tagText.toLowerCase();

    if (searchTagsLower.includes(tagText)) {
      tagSpan.classList.add('searched');
    } else {
      tagSpan.classList.remove('searched');
    }

    if (previewMiddleClickedTags.has(tagKey)) {
      tagSpan.classList.add('middle-selected');
    } else {
      tagSpan.classList.remove('middle-selected');
    }
  });
}

// Infinite scroll for booru
if (booruContent) {
  let scrollSaveTimeout;
  let scrollLoadTimeout;
  
  booruContent.addEventListener('scroll', () => {
    clearTimeout(scrollSaveTimeout);
    scrollSaveTimeout = setTimeout(() => {
      debouncedSettingsSave();
    }, 500);

    clearTimeout(scrollLoadTimeout);
    scrollLoadTimeout = setTimeout(() => {
      // Handle homepage gallery pagination
      if (window.isViewingHomepage) {
        if (isLoadingBooru) return; // Prevent multiple loads while rendering
        
        const scrollTop = booruContent.scrollTop;
        const scrollHeight = booruContent.scrollHeight;
        const clientHeight = booruContent.clientHeight;

        if (scrollTop + clientHeight >= scrollHeight - 300) {
          if (homepageIsFetching) return; // Prevent multiple fetches while fetching

          // Set loading state to prevent multiple loads
          isLoadingBooru = true;
          
          // Show booru-loading spinner
          if (booruLoading) booruLoading.style.display = 'flex';

          // drop all posts from the homepage database table
          try {
            fetch('http://localhost:3001/api/db/homepage', {
              method: 'DELETE',
              headers: { 'Content-Type': 'application/json' }
            }).catch(err => console.warn('Failed to clear homepage posts:', err));
          } catch (err) {
            console.warn('Error clearing homepage posts:', err);
          }
          
          // Show load-more-icon
          const gallery = document.getElementById('gallery-wrapper');
          if (gallery) {
            if (document.getElementById('load-more-icon') == null) {
              const loadMore = document.createElement('div');
              loadMore.id = 'load-more-icon';
              loadMore.innerHTML = '<i class="fa-solid fa-ellipsis" style="color: var(--text-secondary); font-size: 30px;"></i>';
              loadMore.style.cssText = 'display: flex; opacity: 0; justify-content: center; align-items: center; padding: 20px;';
              gallery.appendChild(loadMore);
            }
          }
          
          // Hide the load-more-icon during append operation
          const loadMoreIconBeforeRender = document.getElementById('load-more-icon');
          if (loadMoreIconBeforeRender) {
            loadMoreIconBeforeRender.style.opacity = '0';
          }
          
          // Append more posts and wait for gallery to complete before allowing next load
          loadHomepagePosts(true, true);

          
          // Listen for gallery completion to reset loading state and show icon again
          $(booruGallery).one('jg.complete', function() {
            isLoadingBooru = false;
            // Hide booru-loading spinner after posts are appended
            if (booruLoading) booruLoading.style.display = 'none';
            const loadMoreIcon = document.getElementById('load-more-icon');
            if (loadMoreIcon) {
              // Show the icon again after posts are appended
              loadMoreIcon.style.opacity = '1';
            }
          });

        }
        return;
      }
      
      if (!window.isViewingDownloadsGallery && !window.isViewingHomepage)
        if (isLoadingBooru) return;
      if (!window.hasMoreResults) {
        const booruLoadingIcon = document.getElementById('booru-loading');
        if (booruLoadingIcon) {
          booruLoadingIcon.style.display = 'none';
        }
        // Add end-of-results message if no more content available
        if (!window.hasMoreResults && booruPosts.length > 0) {
          const endMessage = document.createElement('div');
          endMessage.className = 'booru-end-message';
          endMessage.style.cssText = 'text-align: center; padding: 30px; color: var(--text-secondary); font-size: 14px; border-top: 1px solid var(--border); margin-top: 20px;';
          endMessage.innerHTML = `<p>loaded <b>${totalResultCount ?? 0}</b></p> <p><i class="fa-solid fa-xmark"></i> No more results available</p><br><h1>Recommended Tags</h1> <div class="booru-end-tags" id="booru-end-tags"></div>`;
          const existingEndMessage = booruContent.querySelector('.booru-end-message');
          if (existingEndMessage) existingEndMessage.remove();
          booruContent.appendChild(endMessage);
          fillBooruEndTags();
        }
        return;
      }

      // Handle downloads gallery pagination
      if (window.isViewingDownloadsGallery) {
        if (!window.allDownloadedPosts || window.downloadsPaginationIndex >= window.allDownloadedPosts.length) {
          return;
        }
        
        const scrollTop = booruContent.scrollTop;
        const scrollHeight = booruContent.scrollHeight;
        const clientHeight = booruContent.clientHeight;

        if (scrollTop + clientHeight >= scrollHeight - 300) {
          // Load next batch of downloads
          const limit = parseInt(document.getElementById('booru-limit-input')?.value) || 100;
          const nextBatch = window.allDownloadedPosts.slice(window.downloadsPaginationIndex, window.downloadsPaginationIndex + limit);
          
          if (nextBatch.length > 0) {
            // Set loading state to prevent multiple loads
            isLoadingBooru = true;
            
            // Remove end message if it exists
            const endMessage = booruGallery.querySelector('.booru-end-message');
            if (endMessage) endMessage.remove();
            // Show loading indicator
            document.getElementById('load-more-icon')?.remove();
            if (booruLoading) booruLoading.style.display = 'flex';
            
            // Delay rendering to allow loading icon to appear
            setTimeout(() => {
              // Append to booruPosts array
              window.booruPosts = window.booruPosts.concat(nextBatch);
              window.downloadsPaginationIndex += nextBatch.length;
              window.hasMoreResults = window.downloadsPaginationIndex < window.allDownloadedPosts.length;
              
              // Listen for gallery render completion
              $(booruGallery).one('jg.complete', function() {
                // Hide loading indicator and reset loading state after gallery finishes
                if (booruLoading) booruLoading.style.display = 'none';
                isLoadingBooru = false;
              });
              
              // Render with append=true to add to existing gallery
              const seperateByArtist = document.getElementById('downloads-sort-artist-btn')?.classList.contains('btn-accent');
              renderBooruGallery(nextBatch, true, seperateByArtist);
            }, 100);
          }
        }
        return;
      }

      // Allow infinite scroll if we have a pagination token OR if we have posts (first load for non-paginated sources)
      const canLoadMore = booruPaginationToken !== null || window.booruPosts.length > 0;
      if (!canLoadMore) {
        console.log('Cannot load more - no pagination token and no posts');
        return;
      }

      const scrollTop = booruContent.scrollTop;
      const scrollHeight = booruContent.scrollHeight;
      const clientHeight = booruContent.clientHeight;

      if (scrollTop + clientHeight >= scrollHeight - 300) {
        // Only block infinite scroll loading when viewing downloads gallery
        if (!window.isViewingDownloadsGallery) {
          loadBooruImages(true);
        }
      }
    }, 100);
  }, { passive: true });
  
  booruContent.addEventListener('wheel', (e) => {
    if (isLoadingBooru) return;

    // Handle homepage gallery pagination
    if (window.isViewingHomepage) {
      if (e.deltaY > 0) {
        const scrollTop = booruContent.scrollTop;
        const scrollHeight = booruContent.scrollHeight;
        const clientHeight = booruContent.clientHeight;

        const isAtBottom = scrollTop + clientHeight >= scrollHeight - 10;
        const isNotScrollable = scrollHeight <= clientHeight;

        if (isAtBottom || isNotScrollable) {
          // Set loading state to prevent multiple loads
          isLoadingBooru = true;

          // Show booru-loading spinner
          if (booruLoading) booruLoading.style.display = 'flex';

          // drop all posts from the homepage database table
          try {
            fetch('http://localhost:3001/api/db/homepage', {
              method: 'DELETE',
              headers: { 'Content-Type': 'application/json' }
            }).catch(err => console.warn('Failed to clear homepage posts:', err));
          } catch (err) {
            console.warn('Error clearing homepage posts:', err);
          }
          
          // Show load-more-icon
          const gallery = document.getElementById('gallery-wrapper');
          if (gallery) {
            if (document.getElementById('load-more-icon') == null) {
              const loadMore = document.createElement('div');
              loadMore.id = 'load-more-icon';
              loadMore.innerHTML = '<i class="fa-solid fa-ellipsis" style="color: var(--text-secondary); font-size: 30px;"></i>';
              loadMore.style.cssText = 'display: flex; opacity: 0; justify-content: center; align-items: center; padding: 20px;';
              gallery.appendChild(loadMore);
            }
          }

          // Hide the load-more-icon during append operation
          const loadMoreIconBeforeRender = document.getElementById('load-more-icon');
          if (loadMoreIconBeforeRender) {
            loadMoreIconBeforeRender.style.opacity = '0';
          }
          
          // Append more posts and wait for gallery to complete before allowing next load
          loadHomepagePosts(true, true);
          
          // Listen for gallery completion to reset loading state and show icon again
          $(booruGallery).one('jg.complete', function() {
            isLoadingBooru = false;
            // Hide booru-loading spinner after posts are appended
            if (booruLoading) booruLoading.style.display = 'none';
            const loadMoreIcon = document.getElementById('load-more-icon');
            if (loadMoreIcon) {
              // Show the icon again after posts are appended
              loadMoreIcon.style.opacity = '1';
            }
          });
        }
      }
      return;
    }

    if (!window.hasMoreResults) return; // Don't try to load if no more results

    // Handle downloads gallery pagination
    if (window.isViewingDownloadsGallery) {
      if (!window.allDownloadedPosts || window.downloadsPaginationIndex >= window.allDownloadedPosts.length) {
        return;
      }

      if (e.deltaY > 0) {
        const scrollTop = booruContent.scrollTop;
        const scrollHeight = booruContent.scrollHeight;
        const clientHeight = booruContent.clientHeight;

        const isAtBottom = scrollTop + clientHeight >= scrollHeight - 10;
        const isNotScrollable = scrollHeight <= clientHeight;

        if (isAtBottom || isNotScrollable) {
          // Load next batch of downloads
          const limit = parseInt(document.getElementById('booru-limit-input')?.value) || 100;
          const nextBatch = window.allDownloadedPosts.slice(window.downloadsPaginationIndex, window.downloadsPaginationIndex + limit);
          
          if (nextBatch.length > 0) {
            // Set loading state to prevent multiple loads
            isLoadingBooru = true;
            
            // Remove end message if it exists
            const endMessage = booruGallery.querySelector('.booru-end-message');
            if (endMessage) endMessage.remove();
            document.getElementById('load-more-icon')?.remove();
            // Show loading indicator
            if (booruLoading) booruLoading.style.display = 'flex';
            
            // Delay rendering to allow loading icon to appear
            setTimeout(() => {
              // Append to booruPosts array
              window.booruPosts = window.booruPosts.concat(nextBatch);
              window.downloadsPaginationIndex += nextBatch.length;
              window.hasMoreResults = window.downloadsPaginationIndex < window.allDownloadedPosts.length;
              
              // Listen for gallery render completion
              $(booruGallery).one('jg.complete', function() {
                // Hide loading indicator and reset loading state after gallery finishes
                if (booruLoading) booruLoading.style.display = 'none';
                isLoadingBooru = false;
              });
              
              // Render with append=true to add to existing gallery
              const seperateByArtist = document.getElementById('downloads-sort-artist-btn')?.classList.contains('btn-accent');
              renderBooruGallery(nextBatch, true, seperateByArtist);
            }, 100);
          }
        }
      }
      return;
    }

    // Allow infinite scroll if we have a pagination token OR if we have posts
    const canLoadMore = booruPaginationToken !== null || window.booruPosts.length > 0;
    if (!canLoadMore) return;

    if (e.deltaY > 0) {
      const scrollTop = booruContent.scrollTop;
      const scrollHeight = booruContent.scrollHeight;
      const clientHeight = booruContent.clientHeight;

      const isAtBottom = scrollTop + clientHeight >= scrollHeight - 10;
      const isNotScrollable = scrollHeight <= clientHeight;

      if (isAtBottom || isNotScrollable) {
        // Only block infinite scroll loading when viewing downloads gallery
        if (!window.isViewingDownloadsGallery) {
          loadBooruImages(true);
        }
      }
    }
  }, { passive: true });
}

// Justified Gallery handles window resize automatically

// Periodic memory cleanup to prevent leaks
// Runs every 2 minutes to clean up excessive DOM elements and limit array sizes
if (typeof window.booruMemoryCleanupInterval === 'undefined') {
  window.booruMemoryCleanupInterval = setInterval(() => {
    // Only run cleanup if on booru tab
    const booruTab = document.getElementById('booru-tab');
    if (!booruTab || !booruTab.classList.contains('active')) return;
    
    const gallery = document.getElementById('booru-gallery');
    if (!gallery) return;
    
    // Gallery cleanup disabled – keep every DOM element, threshold removed
    // (array size limiter below still runs independently)
    // const items = gallery.querySelectorAll('.booru-image-item');
    // if (items.length > 500) {
    //   console.log(`[Memory Cleanup] Gallery has ${items.length} items, cleaning up oldest ${items.length - 300}...`);
    //   
    //   // IMPORTANT: Destroy JustifiedGallery and unbind events BEFORE removing elements
    //   if (typeof $.fn.justifiedGallery !== 'undefined') {
    //     $(gallery).find('img, video').off('load error');
    //     $(gallery).justifiedGallery('destroy');
    //   }
    //   
    //   // Remove first N items (oldest ones at top)
    //   const itemsToRemove = items.length - 300;
    //   for (let i = 0; i < itemsToRemove; i++) {
    //     const item = items[i];
    //     // Clean up images and videos
    //     const img = item.querySelector('img');
    //     if (img) {
    //       img.src = '';
    //       img.srcset = '';
    //     }
    //     const video = item.querySelector('video');
    //     if (video) {
    //       video.pause();
    //       video.src = '';
    //       video.load();
    //     }
    //     item.remove();
    //   }
    // }
      
      // Reinitialize JustifiedGallery after cleanup
      // (cleanup is currently disabled, so this block is intentionally skipped)
    // end of original cleanup-if (now disabled)
    
    // Limit window.booruPosts array size
    if (window.booruPosts && window.booruPosts.length > 1000 && typeof limitArraySize !== 'undefined') {
      const oldLength = window.booruPosts.length;
      window.booruPosts = limitArraySize(window.booruPosts, 1000);
    }
  }, 120000); // Run every 2 minutes
}

// Initialize on load
initBooruBrowser();

// Load download folder on startup
loadDownloadFolder();

// Expose download functions globally for tabs system
window.checkDownloadedImages = checkDownloadedImages;
window.updateDownloadFolderDisplay = updateDownloadFolderDisplay;
window.getFilenameFromUrl = getFilenameFromUrl;
