import 'package:flutter/material.dart';

void main() {
  runApp(const OmniAgentsMobileApp());
}

enum OmniThemeMode { darkObsidian, oledBlack, daylightPaper }

class OmniAgentsMobileApp extends StatefulWidget {
  const OmniAgentsMobileApp({super.key});

  @override
  State<OmniAgentsMobileApp> createState() => _OmniAgentsMobileAppState();
}

class _OmniAgentsMobileAppState extends State<OmniAgentsMobileApp> {
  int _selectedTab = 0;
  OmniThemeMode _themeMode = OmniThemeMode.darkObsidian;

  ThemeData _buildTheme() {
    switch (_themeMode) {
      case OmniThemeMode.oledBlack:
        return ThemeData.dark().copyWith(scaffoldBackgroundColor: Colors.black);
      case OmniThemeMode.daylightPaper:
        return ThemeData.light().copyWith(scaffoldBackgroundColor: const Color(0xFFF8FAFC));
      case OmniThemeMode.darkObsidian:
        return ThemeData.dark().copyWith(scaffoldBackgroundColor: const Color(0xFF0B0F17));
    }
  }

  static const _tabs = [
    ('Флот', Icons.hub_outlined),
    ('Терминал', Icons.terminal),
    ('Пульт', Icons.verified_user_outlined),
    ('Модели', Icons.memory),
    ('Студия', Icons.slideshow_outlined),
  ];

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'OmniAgents Mobile v8.1',
      debugShowCheckedModeBanner: false,
      theme: _buildTheme(),
      home: Scaffold(
        appBar: AppBar(
          title: const Text('OmniAgents Mobile · LAN/iroh P2P'),
          actions: [
            IconButton(
              icon: const Icon(Icons.contrast),
              tooltip: 'Сменить тему omnicore_theme',
              onPressed: () {
                setState(() {
                  _themeMode = OmniThemeMode.values[(_themeMode.index + 1) % OmniThemeMode.values.length];
                });
              },
            ),
          ],
        ),
        body: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                _tabs[_selectedTab].$1,
                style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 12),
              const Text(
                'Подключено к OmniCoreHostService (RTX 3060 VRAM <= 5.2 ГБ, iroh QUIC Noise_IK, Offline Road Queue SQLCipher).',
              ),
            ],
          ),
        ),
        bottomNavigationBar: NavigationBar(
          selectedIndex: _selectedTab,
          onDestinationSelected: (idx) => setState(() => _selectedTab = idx),
          destinations: _tabs
              .map((t) => NavigationDestination(icon: Icon(t.$2), label: t.$1))
              .toList(),
        ),
      ),
    );
  }
}
