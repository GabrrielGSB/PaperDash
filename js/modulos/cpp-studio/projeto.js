/* O código do C/C++ no projeto e no backup (ver ProjectContent, em js/base/backup.js). Carregado na abertura, mesmo com o C/C++ fechado.
   Com um documento aberto, o código fica no user_state dele (cpp_studio) e já vai no backup com o progresso. Aqui fica o
   que foi escrito sem documento nenhum. */
(() => {
  const KEY = "paperdash-cpp-studio-standalone";

  ProjectContent.register("cpp", {
    keys: ["cpp"],
    reloads: true,
    inProgress: true,

    async collect({ paper }, payload) {
      await window.CppStudio?.leaveProject();
      if (paper) return null;
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (err) { console.warn("Aviso ao ler o código C/C++ para backup:", err); }
      if (!saved || typeof saved !== "object") return null;
      payload.cpp = saved;
      return "código C/C++";
    },

    restore({ cpp }, { paper }) {
      if (paper || !cpp || typeof cpp !== "object") return null;
      localStorage.setItem(KEY, JSON.stringify(cpp));
      return "Código C/C++ restaurado";
    },

    // O progresso de um projeto em branco é descartado quando um documento entra no lugar: o código vai junto
    async move({ oldId, newId }) {
      const code = (await DB.getUserState(oldId))?.cpp_studio;
      if (!code) return;
      const state = (await DB.getUserState(newId)) || defaultUserState(newId);
      if (!state.cpp_studio) await DB.saveUserState({ ...state, cpp_studio: code });
    }
  });
})();
