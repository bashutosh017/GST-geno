# GST Geno

<p align="center">
  <strong>A Simple, Offline-First GST Invoice Generator for Android</strong>
</p>

<p align="center">
  Create, manage, and export GST invoices directly from your Android device.
  No constant internet connection required.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Platform-Android-brightgreen?style=for-the-badge&logo=android" alt="Android"/>
  <img src="https://img.shields.io/badge/Framework-React%20Native-blue?style=for-the-badge&logo=react" alt="React Native"/>
  <img src="https://img.shields.io/badge/Powered%20By-Expo-black?style=for-the-badge&logo=expo" alt="Expo"/>
  <img src="https://img.shields.io/badge/Version-1.0.0-orange?style=for-the-badge" alt="Version"/>
</p>

<p align="center">
  <a href="https://github.com/bashutosh017/GST-Geno/releases/latest">Download APK</a> ·
  <a href="https://github.com/bashutosh017/GST-Geno/issues">Report a Bug</a> ·
  <a href="https://github.com/bashutosh017/GST-Geno">Source Code</a>
</p>

---

## About GST Geno

**GST Geno** is an offline-first GST invoice generation application built for Android using React Native and Expo.

The project aims to make everyday invoice management simpler for small businesses and individuals who need a convenient way to maintain customer records, manage products, generate GST invoices, and keep track of previous transactions.

Instead of depending on a cloud-based service for everyday operations, GST Geno is designed around local data storage, allowing users to work directly from their devices.

Whether you are creating an invoice, managing your product catalogue, or checking previous bills, GST Geno brings these essential operations together in one application.

## Features

### Invoice Management
- Create GST invoices from your Android device.
- Add customer and product information.
- Manage invoice items and quantities.
- Generate invoice documents in PDF format.
- Maintain invoice history.

### Customer Management
- Add and manage customer records.
- Store customer information for future invoices.
- Reuse saved customer details.

### Product Management
- Add products to your catalogue.
- Manage product information.
- Select saved products while preparing invoices.
- Enter product prices inclusive of GST; GST is calculated within the entered price.

### Business Information
- Maintain business details used in invoices.
- Configure relevant invoice information.
- Include UPI payment information.

### UPI & QR Code
- Display UPI payment information on invoices.
- Include a QR code for convenient payment scanning.

### Offline-First Experience
- Designed for local, device-based usage.
- No mandatory cloud account for routine invoice operations.
- Keep everyday invoice management accessible without continuous internet access.

---

## Screenshots

> Screenshots will be added here as the application UI is finalized.

| Dashboard | Invoice Creation |
|---|---|
| Add dashboard screenshot here | Add invoice screen screenshot here |

| Invoice History | Generated Invoice |
|---|---|
| Add history screenshot here | Add PDF screenshot here |

---

## Download & Installation

The easiest way to install GST Geno is through the GitHub Releases page.

### Latest Release

**Version:** `v1.0.0`  
**Platform:** Android  
**Package:** APK

<p align="center">
  <a href="https://github.com/bashutosh017/GST-Geno/releases/latest">
    <img src="https://img.shields.io/badge/Download-GST%20Geno%20APK-success?style=for-the-badge&logo=android" alt="Download GST Geno"/>
  </a>
</p>

### Installation Steps

1. Open the [Latest Releases](https://github.com/bashutosh017/GST-Geno/releases/latest) page.
2. Download the `GST-geno-v1.0.0.apk` file.
3. Open the downloaded APK on your Android device.
4. Allow installation from this source if Android asks for permission.
5. Complete the installation.
6. Launch GST Geno.

**Note:** Android may display a warning when installing an application downloaded outside the Play Store. Only download the APK from this official repository.

---

## Technology Stack

GST Geno is built using the following technologies:

| Technology | Purpose |
|---|---|
| React Native | Cross-platform mobile application framework |
| Expo | Application development and build tooling |
| TypeScript | Type-safe application development |
| SQLite | Local database storage |
| Expo EAS Build | Android application builds |

---

## Project Structure

The project follows a modular application structure.

```text
GST-Geno/
│
├── app/                    # Application routing
│
├── src/
│   ├── screens/            # Application screens
│   ├── services/           # Application services
│   ├── components/         # Reusable UI components
│   └── ...
│
├── assets/                 # Images and application assets
├── android/                # Android native project
│
├── app.json                # Expo configuration
├── eas.json                # EAS build configuration
├── package.json            # Dependencies and scripts
├── tsconfig.json           # TypeScript configuration
└── README.md
```

*The structure above is representative. Refer to the repository for the current implementation.*

---

## Run Locally

Want to explore the source code or contribute to GST Geno?

### Prerequisites

- Node.js
- npm
- Git
- Android Studio (for local Android development)
- Expo CLI / EAS CLI as required

### 1. Clone the repository

```bash
git clone https://github.com/bashutosh017/GST-Geno.git
```

### 2. Navigate into the project

```bash
cd GST-Geno
```

### 3. Install dependencies

```bash
npm install
```

### 4. Start the development server

```bash
npx expo start
```

Follow the Expo instructions to open the application on a compatible development device or emulator.

> Native modules and development-build requirements may differ from Expo Go. Follow the project's configuration when setting up an Android development environment.

---

## Privacy & Data

GST Geno is designed with an offline-first approach.

- Routine application data is intended to be stored locally on the device.
- No public cloud database is required for normal invoice operations.
- Users should protect their devices and any exported invoice documents.
- Uninstalling the application or clearing its data may result in the loss of locally stored records.

**Important:** Do not use real customer information, GSTINs, bank details, or private business records when sharing screenshots, logs, or bug reports publicly.

---

## Roadmap

GST Geno is an evolving project. Planned improvements include:

- [ ] Improve invoice customization.
- [ ] Add more invoice templates.
- [ ] Improve PDF export and sharing.
- [ ] Add backup and restore functionality.
- [ ] Improve application performance.
- [ ] Add automated testing.
- [ ] Improve accessibility and user experience.
- [ ] Publish future Android releases.

Roadmap items are planned improvements, not necessarily implemented features.

---

## Contributing

Contributions, suggestions, and bug reports are welcome!

If you would like to improve GST Geno:

1. Fork this repository.
2. Create a new branch.
3. Make your changes.
4. Test your changes.
5. Commit your work.
6. Open a Pull Request.

### Example

```bash
git checkout -b feature/your-feature
```

Commit your changes:

```bash
git add .
git commit -m "Add: your feature description"
```

Push your branch:

```bash
git push origin feature/your-feature
```

Then open a Pull Request on GitHub.

For bugs or feature requests, please use the [Issues](https://github.com/bashutosh017/GST-Geno/issues) section.

---

## Version History

| Version | Status | Description |
|---|---|---|
| v1.0.0 | Initial release | First Android APK release |

For the latest updates, visit [GitHub Releases](https://github.com/bashutosh017/GST-Geno/releases).

---

## Disclaimer

GST Geno is an independent software project intended to assist with invoice preparation and record management.

It is not an official government application and is not affiliated with the Goods and Services Tax Network (GSTN), the Government of India, or any government department.

Users are responsible for verifying invoice details, applicable GST rates, tax calculations, and compliance with current Indian GST regulations before issuing invoices.

---

## License

No open-source license has been added yet.

Until a license is added, the source code remains subject to the default copyright protections. Please contact the repository owner before redistributing or reusing the project.

---

## Developer

**Created and maintained by [bashutosh017](https://github.com/bashutosh017).**

Built with the goal of making everyday business operations simpler through practical software.

<p align="center">
  <strong>GST Geno — Simple Invoicing. Offline Convenience.</strong>
</p>

<p align="center">
  ⭐ If you find this project useful, consider starring the repository!
</p>
