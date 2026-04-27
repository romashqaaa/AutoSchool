
  // Управление видимостью header при прокрутке
  let lastScrollTop = 0;
  const header = document.querySelector('header');
  const scrollThreshold = 100; // Порог прокрутки для скрытия

  window.addEventListener('scroll', () => {
    const currentScroll = window.pageYOffset || document.documentElement.scrollTop;
    
    if (currentScroll > lastScrollTop && currentScroll > scrollThreshold) {
      // Прокрутка вниз - скрываем header
      header.classList.add('header-hidden');
    } else {
      // Прокрутка вверх - показываем header
      header.classList.remove('header-hidden');
    }
    
    lastScrollTop = currentScroll <= 0 ? 0 : currentScroll;
  });

  // Мобильное меню
  const mobileMenuToggle = document.querySelector('.mobile-menu-toggle');
  const nav = document.querySelector('nav');

  if (mobileMenuToggle) {
    mobileMenuToggle.addEventListener('click', () => {
      nav.classList.toggle('active');
    });
  }

  // Закрытие меню при клике вне его
  document.addEventListener('click', (e) => {
    if (!header.contains(e.target)) {
      nav.classList.remove('active');
    }
  });

  // Закрытие меню при клике на пункт меню
  nav.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', () => {
      nav.classList.remove('active');
    });
  });
