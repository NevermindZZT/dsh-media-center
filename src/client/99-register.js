// register — 插槽注册：把工作台挂到 sidebar.panellist 与 main
    function PanelIcon(props) {
      const size = props?.size || 20;
      const active = !!props?.active;
      const color = active ? 'var(--dsw-static-deepseek-500, #3b82f6)' : 'currentColor';
      return Icon.hardDrive({ size, color });
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        // Register sidebar panel icon
        ctx.slots.inject('sidebar.panellist', () => {
          return ctx.slots.register({
            name: 'sidebar.panellist',
            id: 'media-center',
            order: 35,
            label: () => '媒体中心'
          }, PanelIcon);
        });

        // Register main view workstation
        ctx.slots.inject('main', () => {
          return ctx.slots.register({
            name: 'main',
            key: 'media-center'
          }, MediaCenterWorkbench);
        });
      }
    };
  }
});

