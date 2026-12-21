(() => {
  const capacitor = window.Capacitor;
  if (capacitor?.getPlatform() !== 'ios') return;

  let sharing = false;
  window.sdShareBackup = async (filename, data) => {
    if (sharing) return;
    sharing = true;
    try {
      const { Filesystem, Share } = capacitor.Plugins;
      const file = await Filesystem.writeFile({
        path: filename,
        data,
        directory: 'CACHE',
        encoding: 'utf8'
      });
      await Share.share({ title: 'Saturday Dynasty Backup', files: [file.uri] });
    } catch (error) {
      if (error.message !== 'Share canceled') throw error;
    } finally {
      sharing = false;
    }
  };
})();
