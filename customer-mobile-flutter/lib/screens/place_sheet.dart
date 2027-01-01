import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../data/api.dart';
import '../data/places.dart';
import '../widgets/parts.dart';
import '../widgets/product_card.dart';

IconData placeIcon(String label) => switch (label.toLowerCase()) {
  'home' => Icons.home_outlined,
  'work' || 'office' => Icons.work_outline,
  'shop' => Icons.storefront_outlined,
  'farm' => Icons.agriculture_outlined,
  _ => Icons.location_on_outlined,
};

String placeText(Map p) => [
  '${p['address'] ?? ''}'.isEmpty ? 'Location saved' : '${p['address']}',
  if ('${p['phone'] ?? ''}'.isNotEmpty) '${p['phone']}',
].join(' · ');

InputDecoration box(String label, {String? prefix}) =>
    InputDecoration(labelText: label, prefixText: prefix);

/// Add or change a saved place. Gives back the saved place, or null when closed.
Future<Map?> savePlace(
  BuildContext context,
  Api api, {
  Map? place,
  String phone = '',
  String address = '',
  String latitude = '',
  String longitude = '',
}) => showModalBottomSheet<Map>(
  context: context,
  isScrollControlled: true,
  showDragHandle: true,
  backgroundColor: Colors.white,
  builder: (_) => _PlaceSheet(
    api: api,
    place: place,
    phone: '${place?['phone'] ?? phone}',
    address: '${place?['address'] ?? address}',
    latitude: '${place?['latitude'] ?? latitude}',
    longitude: '${place?['longitude'] ?? longitude}',
  ),
);

class _PlaceSheet extends StatefulWidget {
  const _PlaceSheet({
    required this.api,
    required this.place,
    required this.phone,
    required this.address,
    required this.latitude,
    required this.longitude,
  });
  final Api api;
  final Map? place;
  final String phone, address, latitude, longitude;
  @override
  State<_PlaceSheet> createState() => _PlaceSheetState();
}

class _PlaceSheetState extends State<_PlaceSheet> {
  late final label = TextEditingController(
        text: '${widget.place?['label'] ?? ''}',
      ),
      phone = TextEditingController(text: widget.phone),
      address = TextEditingController(text: widget.address);
  late String latitude = widget.latitude, longitude = widget.longitude;
  String error = '';
  bool busy = false;
  @override
  void dispose() {
    for (final c in [label, phone, address]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> act(Future<void> Function() work) async {
    if (busy) return;
    setState(() {
      busy = true;
      error = '';
    });
    try {
      await work();
    } catch (e) {
      if (mounted) setState(() => error = '$e');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> save() async {
    if (label.text.trim().isEmpty) {
      throw const ApiError('Give this place a name, like Home.');
    }
    if (!isMobile(phone.text)) {
      throw const ApiError('Enter a 10-digit mobile number.');
    }
    if (latitude.isEmpty || longitude.isEmpty) {
      throw const ApiError('Tap Use my location while you are at this place.');
    }
    final id = widget.place?['id'];
    final saved = await widget.api.call(
      id == null ? '/customer/addresses' : '/customer/addresses/$id',
      method: id == null ? 'POST' : 'PUT',
      body: {
        'label': label.text.trim(),
        'address': address.text.trim(),
        'phone': phone.text.trim(),
        'latitude': latitude,
        'longitude': longitude,
      },
    );
    if (mounted) Navigator.pop(context, saved as Map);
  }

  @override
  Widget build(BuildContext context) => SafeArea(
    child: SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(
        20,
        0,
        20,
        16 + MediaQuery.viewInsetsOf(context).bottom,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            widget.place == null
                ? 'Save a place'
                : 'Change ${widget.place!['label']}',
            style: const TextStyle(
              fontSize: 20,
              fontWeight: FontWeight.w800,
              color: ink,
            ),
          ),
          const SizedBox(height: 14),
          Wrap(
            spacing: 8,
            children: [
              for (final name in const ['Home', 'Work', 'Shop', 'Farm'])
                ChoiceChip(
                  showCheckmark: false,
                  avatar: Icon(placeIcon(name), size: 18, color: leaf),
                  label: Text(name),
                  selected: label.text == name,
                  onSelected: (_) => setState(() => label.text = name),
                ),
            ],
          ),
          const SizedBox(height: 14),
          TextField(
            controller: label,
            maxLength: 80,
            onChanged: (_) => setState(() {}),
            decoration: box('Name of this place').copyWith(counterText: ''),
          ),
          const SizedBox(height: 12),
          MobileField(phone),
          const SizedBox(height: 12),
          TextField(
            controller: address,
            maxLines: 2,
            maxLength: 500,
            decoration: box('Address or landmark (optional)')
                .copyWith(counterText: ''),
          ),
          const SizedBox(height: 12),
          LocationButton(
            found: latitude.isNotEmpty,
            onPressed: busy
                ? null
                : () => act(() async {
                    final at = await phoneLocation();
                    if (!mounted) return;
                    setState(() {
                      latitude = at.latitude;
                      longitude = at.longitude;
                    });
                  }),
          ),
          if (error.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Notice(error, tone: Tone.bad),
            ),
          const SizedBox(height: 14),
          FilledButton(
            onPressed: busy ? null : () => act(save),
            child: Text(busy ? 'Please wait…' : 'Save'),
          ),
        ],
      ),
    ),
  );
}

class MobileField extends StatelessWidget {
  const MobileField(
    this.controller, {
    super.key,
    this.label = 'Contact mobile number',
    this.help,
    this.enabled = true,
    this.onDone,
  });
  final TextEditingController controller;
  final String label;
  final String? help;
  final bool enabled;
  final VoidCallback? onDone;
  @override
  Widget build(BuildContext context) => TextField(
    controller: controller,
    enabled: enabled,
    keyboardType: TextInputType.phone,
    autofillHints: const [AutofillHints.telephoneNumberNational],
    onSubmitted: (_) => onDone?.call(),
    inputFormatters: [
      FilteringTextInputFormatter.digitsOnly,
      LengthLimitingTextInputFormatter(10),
    ],
    decoration: box(label, prefix: '+91 ').copyWith(
      helperText: help,
      helperMaxLines: 2,
      floatingLabelBehavior: FloatingLabelBehavior.always,
    ),
  );
}

/// Says clearly whether the location is known.
class LocationButton extends StatelessWidget {
  const LocationButton({
    super.key,
    required this.found,
    required this.onPressed,
  });
  final bool found;
  final VoidCallback? onPressed;
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      OutlinedButton.icon(
        onPressed: onPressed,
        icon: const Icon(Icons.my_location_rounded),
        label: const Text('Use my location'),
      ),
      const SizedBox(height: 10),
      AnimatedSwitcher(
        duration: motion(context),
        child: found
            ? const Notice(
                'Tap Use my location again to change it.',
                icon: Icons.check_circle_outline_rounded,
                title: 'Location found',
              )
            : Text(
                'Your location is needed to find the nearest shop.',
                style: Theme.of(context).textTheme.bodySmall,
              ),
      ),
    ],
  );
}
