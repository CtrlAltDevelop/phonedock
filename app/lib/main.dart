import 'dart:async';
import 'dart:convert';
import 'dart:ui' show ImageFilter;

import 'package:material_ui/material_ui.dart';
import 'package:http/http.dart' as http;
import 'package:multicast_dns/multicast_dns.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:webview_flutter/webview_flutter.dart';

void main() => runApp(const PhoneDockApp());

class PhoneDockApp extends StatelessWidget {
  const PhoneDockApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'PhoneDock',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF4F8CFF),
          brightness: Brightness.dark,
        ),
        scaffoldBackgroundColor: const Color(0xFF080B12),
        useMaterial3: true,
      ),
      home: const HomePage(),
    );
  }
}

/// A paired agent we can connect to.
class Pairing {
  Pairing({required this.host, required this.port, required this.id, required this.token});

  final String host;
  final int port;
  final String id;
  final String token;

  String get panelUrl =>
      'http://$host:$port/panel/?device=${Uri.encodeComponent(id)}&token=${Uri.encodeComponent(token)}';

  Map<String, dynamic> toJson() => {'host': host, 'port': port, 'id': id, 'token': token};

  static Pairing? fromJson(String? s) {
    if (s == null) return null;
    final m = jsonDecode(s) as Map<String, dynamic>;
    return Pairing(host: m['host'], port: m['port'], id: m['id'], token: m['token']);
  }
}

class HomePage extends StatefulWidget {
  const HomePage({super.key});

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  Pairing? _pairing;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _restore();
  }

  Future<void> _restore() async {
    final prefs = await SharedPreferences.getInstance();
    setState(() {
      _pairing = Pairing.fromJson(prefs.getString('pairing'));
      _loading = false;
    });
  }

  Future<void> _save(Pairing p) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('pairing', jsonEncode(p.toJson()));
    setState(() => _pairing = p);
  }

  Future<void> _forget() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove('pairing');
    setState(() => _pairing = null);
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    final pairing = _pairing;
    if (pairing != null) {
      return PanelPage(pairing: pairing, onForget: _forget);
    }
    return DiscoveryPage(onPaired: _save);
  }
}

/// Full-screen WebView that renders the panel served by the agent.
class PanelPage extends StatefulWidget {
  const PanelPage({super.key, required this.pairing, required this.onForget});

  final Pairing pairing;
  final VoidCallback onForget;

  @override
  State<PanelPage> createState() => _PanelPageState();
}

class _PanelPageState extends State<PanelPage> {
  late final WebViewController _controller;

  @override
  void initState() {
    super.initState();
    _controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(const Color(0xFF080B12))
      ..loadRequest(Uri.parse(widget.pairing.panelUrl));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Stack(
          children: [
            WebViewWidget(controller: _controller),
            Positioned(
              top: 4,
              right: 4,
              child: _MenuButton(
                onReload: () => _controller.reload(),
                onForget: widget.onForget,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _MenuButton extends StatelessWidget {
  const _MenuButton({required this.onReload, required this.onForget});

  final VoidCallback onReload;
  final VoidCallback onForget;

  @override
  Widget build(BuildContext context) {
    return Opacity(
      opacity: 0.4,
      child: PopupMenuButton<String>(
        color: const Color(0xE6161B26),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: Colors.white.withValues(alpha: 0.13)),
        ),
        icon: const Icon(Icons.more_vert, size: 20),
        onSelected: (v) {
          if (v == 'reload') onReload();
          if (v == 'forget') onForget();
        },
        itemBuilder: (_) => const [
          PopupMenuItem(value: 'reload', child: Text('Reload')),
          PopupMenuItem(value: 'forget', child: Text('Disconnect / re-pair')),
        ],
      ),
    );
  }
}

/// Discovers agents via mDNS and lets the user pair, or enter an address.
class DiscoveryPage extends StatefulWidget {
  const DiscoveryPage({super.key, required this.onPaired});

  final void Function(Pairing) onPaired;

  @override
  State<DiscoveryPage> createState() => _DiscoveryPageState();
}

class _ServerEntry {
  _ServerEntry(this.name, this.host, this.port);
  final String name;
  final String host;
  final int port;
}

class _DiscoveryPageState extends State<DiscoveryPage> {
  final List<_ServerEntry> _servers = [];
  bool _scanning = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _scan();
  }

  Future<void> _scan() async {
    setState(() {
      _scanning = true;
      _servers.clear();
      _error = null;
    });
    final client = MDnsClient();
    try {
      await client.start();
      const service = '_phonedock._tcp.local';
      await for (final ptr in client.lookup<PtrResourceRecord>(
        ResourceRecordQuery.serverPointer(service),
      )) {
        await for (final srv in client.lookup<SrvResourceRecord>(
          ResourceRecordQuery.service(ptr.domainName),
        )) {
          await for (final ip in client.lookup<IPAddressResourceRecord>(
            ResourceRecordQuery.addressIPv4(srv.target),
          )) {
            final entry = _ServerEntry(
              srv.target.replaceAll('.local', ''),
              ip.address.address,
              srv.port,
            );
            if (!_servers.any((e) => e.host == entry.host && e.port == entry.port)) {
              setState(() => _servers.add(entry));
            }
          }
        }
      }
    } catch (e) {
      setState(() => _error = 'Discovery failed: $e');
    } finally {
      client.stop();
      if (mounted) setState(() => _scanning = false);
    }
  }

  Future<void> _pair(String host, int port) async {
    final media = MediaQuery.of(context);
    final size = media.size;
    final dpr = media.devicePixelRatio;
    final metrics = {
      'w': (size.width * dpr).round(),
      'h': (size.height * dpr).round(),
      'dpr': dpr,
      'orientation': size.width >= size.height ? 'landscape' : 'portrait',
    };
    try {
      final resp = await http
          .post(
            Uri.parse('http://$host:$port/api/pair'),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode({'name': _deviceName(), 'metrics': metrics}),
          )
          .timeout(const Duration(seconds: 8));
      if (resp.statusCode != 200) {
        _showError('Pairing failed (${resp.statusCode})');
        return;
      }
      final m = jsonDecode(resp.body) as Map<String, dynamic>;
      widget.onPaired(Pairing(host: host, port: port, id: m['id'], token: m['token']));
    } catch (e) {
      _showError('Could not reach $host:$port');
    }
  }

  String _deviceName() {
    final s = MediaQuery.of(context).size;
    final kind = s.shortestSide >= 600 ? 'Tablet' : 'Phone';
    return 'PhoneDock $kind';
  }

  void _showError(String msg) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
  }

  Future<void> _manualEntry() async {
    final controller = TextEditingController(text: '192.168.1.10:8766');
    final value = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Connect by address'),
        content: TextField(
          controller: controller,
          decoration: const InputDecoration(hintText: 'host:port'),
          keyboardType: TextInputType.url,
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          TextButton(onPressed: () => Navigator.pop(ctx, controller.text), child: const Text('Connect')),
        ],
      ),
    );
    if (value == null) return;
    final parts = value.trim().split(':');
    final host = parts[0];
    final port = parts.length > 1 ? int.tryParse(parts[1]) ?? 8766 : 8766;
    await _pair(host, port);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      extendBodyBehindAppBar: true,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0,
        title: const Text('PhoneDock', style: TextStyle(fontWeight: FontWeight.w700)),
        actions: [
          IconButton(
            icon: _scanning
                ? const SizedBox(
                    width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.refresh),
            onPressed: _scanning ? null : _scan,
          ),
        ],
      ),
      body: _Aurora(
        child: SafeArea(
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              const Padding(
                padding: EdgeInsets.only(left: 4, bottom: 10),
                child: Text(
                  'NEARBY COMPUTERS',
                  style: TextStyle(
                    fontSize: 12,
                    letterSpacing: 1.4,
                    fontWeight: FontWeight.w600,
                    color: Colors.white54,
                  ),
                ),
              ),
              if (_servers.isEmpty && !_scanning)
                const _Glass(
                  padding: EdgeInsets.symmetric(vertical: 32, horizontal: 20),
                  child: Column(
                    children: [
                      Icon(Icons.wifi_find_rounded, size: 36, color: Colors.white54),
                      SizedBox(height: 12),
                      Text(
                        'No agents found on this Wi-Fi',
                        style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
                      ),
                      SizedBox(height: 6),
                      Text(
                        'Start the PhoneDock agent on your computer, then pull to refresh.',
                        textAlign: TextAlign.center,
                        style: TextStyle(color: Colors.white54),
                      ),
                    ],
                  ),
                ),
              ..._servers.map(
                (s) => Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: _Glass(
                    onTap: () => _pair(s.host, s.port),
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                    child: Row(
                      children: [
                        const Icon(Icons.computer_rounded, color: Color(0xFF6B95FF)),
                        const SizedBox(width: 14),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                s.name,
                                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
                              ),
                              Text(
                                '${s.host}:${s.port}',
                                style: const TextStyle(color: Colors.white54, fontSize: 13),
                              ),
                            ],
                          ),
                        ),
                        const Icon(Icons.link_rounded, color: Colors.white54),
                      ],
                    ),
                  ),
                ),
              ),
              if (_error != null)
                Padding(
                  padding: const EdgeInsets.only(top: 12),
                  child: Text(_error!, style: const TextStyle(color: Colors.redAccent)),
                ),
              const SizedBox(height: 24),
              _Glass(
                onTap: _manualEntry,
                padding: const EdgeInsets.symmetric(vertical: 14),
                child: const Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(Icons.keyboard_rounded, size: 20),
                    SizedBox(width: 10),
                    Text('Connect by address', style: TextStyle(fontWeight: FontWeight.w600)),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Soft aurora backdrop shared by the app's native screens (matches the panel).
class _Aurora extends StatelessWidget {
  const _Aurora({required this.child});

  final Widget child;

  static Widget _blob(Alignment at, Color color) => Positioned.fill(
        child: DecoratedBox(
          decoration: BoxDecoration(
            gradient: RadialGradient(
              center: at,
              radius: 0.9,
              colors: [color, color.withValues(alpha: 0)],
            ),
          ),
        ),
      );

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        const Positioned.fill(child: ColoredBox(color: Color(0xFF080B12))),
        _blob(const Alignment(-0.8, -0.8), const Color(0x666B95FF)),
        _blob(const Alignment(0.9, -0.5), const Color(0x55B07BFF)),
        _blob(const Alignment(0.1, 1.0), const Color(0x4022D3BF)),
        Positioned.fill(child: child),
      ],
    );
  }
}

/// Frosted-glass surface: blur, translucent fill, hairline border, top sheen.
class _Glass extends StatelessWidget {
  const _Glass({
    required this.child,
    this.onTap,
    this.padding = const EdgeInsets.all(16),
  });

  final Widget child;
  final VoidCallback? onTap;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    final shape = BorderRadius.circular(20);
    return ClipRRect(
      borderRadius: shape,
      child: BackdropFilter(
        filter: ImageFilter.blur(sigmaX: 22, sigmaY: 22),
        child: DecoratedBox(
          decoration: BoxDecoration(
            borderRadius: shape,
            border: Border.all(color: Colors.white.withValues(alpha: 0.13)),
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [
                Colors.white.withValues(alpha: 0.13),
                Colors.white.withValues(alpha: 0.05),
              ],
            ),
          ),
          child: Material(
            type: MaterialType.transparency,
            child: InkWell(
              onTap: onTap,
              borderRadius: shape,
              child: Padding(padding: padding, child: child),
            ),
          ),
        ),
      ),
    );
  }
}
