import { useState, useEffect } from 'react';
import { ethers } from 'ethers';
import { CONTRACT_ADDRESS, CONTRACT_ABI, PINATA_JWT, ALCHEMY_API_KEY } from './contractConfig';
import './App.css';

function App() {
  const [account, setAccount] = useState('');
  const [nftItems, setNftItems] = useState([]);
  const [myNfts, setMyNfts] = useState([]); 
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState('market'); // 'market', 'list-form', atau 'my-nfts'

  // Form Minting
  const [nftName, setNftName] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);

  // Form Jual NFT (Mendukung NFT Internal & Luar)
  const [listContractAddress, setListContractAddress] = useState(''); 
  const [listTokenId, setListTokenId] = useState('');
  const [listPrice, setListPrice] = useState('');

  // FUNGSI UNTUK MEMASTIKAN USER BERADA DI JARINGAN SEPOLIA (CHAIN ID: 11155111)
  const pastikanJaringanSepolia = async (provider) => {
    const network = await provider.getNetwork();
    if (network.chainId !== 11155111) {
      try {
        // Minta MetaMask beralih ke Sepolia secara otomatis
        await window.ethereum.request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId: '0xaa36a7' }], // 11155111 dalam bentuk Hexadecimal
        });
      } catch (error) {
        alert("Harap ubah jaringan MetaMask Anda ke Sepolia Test Network!");
        throw new Error("Salah Jaringan");
      }
    }
  };

  // HUBUNGKAN WALLET METAMASK
  const connectWallet = async () => {
    if (window.ethereum) {
      try {
        setLoading(true);
        const provider = new ethers.providers.Web3Provider(window.ethereum);
        await pastikanJaringanSepolia(provider); // Cek jaringan dulu saat konek

        const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
        setAccount(accounts[0]);
      } catch (error) {
        console.error(error);
      } finally {
        setLoading(false);
      }
    } else {
      alert("MetaMask tidak terdeteksi! Silakan instal ekstensi MetaMask.");
    }
  };

  const disconnectWallet = () => {
    setAccount('');
    setView('market');
  };

  // GATEWAY CONVERTER UNTUK IPFS URL
  const konversiIpfsKeHttp = (url) => {
    if (!url) return "https://via.placeholder.com/150";
    if (url.startsWith("ipfs://")) {
      return `https://ipfs.io/ipfs/${url.replace("ipfs://", "")}`;
    }
    return url;
  };

  // UNGHAH ASSET KE PINATA IPFS
  const uploadToPinata = async () => {
    if (!selectedFile || !nftName) throw new Error("Nama dan file gambar wajib diisi!");

    const formData = new FormData();
    formData.append('file', selectedFile);

    const fileResponse = await fetch('https://api.pinata.cloud/pinning/pinFileToIPFS', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${PINATA_JWT}` },
      body: formData
    });
    
    if (!fileResponse.ok) throw new Error("Gagal mengunggah gambar ke Pinata IPFS.");
    const fileData = await fileResponse.json();
    // GANTI MENJADI HTTP GATEWAY DIRECT:
    const imageIpfsUri = `https://ipfs.io/ipfs/${fileData.IpfsHash}`;

    const metadata = {
      name: nftName,
      description: "Aset NFT Terverifikasi Blockchain Bursa Hub",
      image: imageIpfsUri 
    };

    const jsonResponse = await fetch('https://api.pinata.cloud/pinning/pinJSONToIPFS', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${PINATA_JWT}`
      },
      body: JSON.stringify(metadata)
    });
    
    if (!jsonResponse.ok) throw new Error("Gagal mengunggah metadata JSON.");
    const jsonData = await jsonResponse.json();
    return `https://ipfs.io/ipfs/${jsonData.IpfsHash}`;
  };

  // FITUR 1: MINTING NFT BARU
  const handleMintNFT = async (e) => {
    e.preventDefault();
    try {
      setLoading(true);
      const provider = new ethers.providers.Web3Provider(window.ethereum);
      await pastikanJaringanSepolia(provider); // Proteksi jaringan sebelum transaksi

      alert("Langkah 1: Mengunggah aset gambar dan metadata ke IPFS...");
      const tokenURIFinal = await uploadToPinata();

      alert("Langkah 2: Menandatangani pembuatan NFT di MetaMask...");
      const signer = provider.getSigner();
      const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);

      const tx = await contract.mintNFT(nftName, tokenURIFinal);
      await tx.wait();

      alert("Sukses! NFT baru Anda berhasil dicetak.");
      setNftName('');
      setSelectedFile(null);
      setView('my-nfts');
      loadMyNFTs();
    } catch (error) {
      console.error(error);
      alert("Proses pencetakan gagal.");
    } finally {
      setLoading(false);
    }
  };

  // FITUR 2: LISTING NFT UNTUK DIJUAL
  const handleListNFT = async (e) => {
    e.preventDefault();
    if (!listTokenId || !listPrice) return alert("Harap isi Token ID dan Harga!");
    const targetContract = listContractAddress.trim() || CONTRACT_ADDRESS;

    try {
      setLoading(true);
      const provider = new ethers.providers.Web3Provider(window.ethereum);
      await pastikanJaringanSepolia(provider);

      const signer = provider.getSigner();
      const erc721Abi = [
        "function setApprovalForAll(address operator, bool approved) external",
        "function isApprovedForAll(address owner, address operator) view returns (bool)"
      ];

      const nftContract = new ethers.Contract(targetContract, erc721Abi, signer);
      const userAddress = await signer.getAddress();
      
      const isApproved = await nftContract.isApprovedForAll(userAddress, CONTRACT_ADDRESS);

      if (!isApproved) {
        alert("Harap konfirmasi transaksi memberikan izin jual NFT kepada Marketplace...");
        const approveTx = await nftContract.setApprovalForAll(CONTRACT_ADDRESS, true);
        await approveTx.wait();
      }

      alert("Memindahkan NFT ke bursa pasar...");
      const marketplaceContract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
      const hargaWei = ethers.utils.parseEther(listPrice);

      const tx = await marketplaceContract.listNFT(targetContract, listTokenId, hargaWei);
      await tx.wait();

      alert("Sukses! NFT berhasil dipajang di pasar.");
      setListContractAddress('');
      setListTokenId('');
      setListPrice('');
      setView('market');
      loadMarketplace();
    } catch (error) {
      console.error(error);
      alert("Gagal melakukan listing.");
    } finally {
      setLoading(false);
    }
  };

  // FITUR 3: BELI NFT DARI ETALASE
  const handleBuyNFT = async (marketItemId, hargaEth) => {
    try {
      setLoading(true);
      const provider = new ethers.providers.Web3Provider(window.ethereum);
      await pastikanJaringanSepolia(provider);

      const signer = provider.getSigner();
      const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);

      const tx = await contract.buyNFT(marketItemId, {
        value: ethers.utils.parseEther(hargaEth)
      });
      await tx.wait();

      alert("Pembelian Berhasil! Mengalihkan ke halaman koleksi Anda...");
      setView('my-nfts');
      loadMyNFTs();
    } catch (error) {
      console.error(error);
      alert("Transaksi pembelian dibatalkan.");
    } finally {
      setLoading(false);
    }
  };

  // FITUR 4: DELIST (TARIK DARI PASAR)
  const handleDelistNFT = async (marketItemId) => {
    try {
      setLoading(true);
      const provider = new ethers.providers.Web3Provider(window.ethereum);
      await pastikanJaringanSepolia(provider);

      const signer = provider.getSigner();
      const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);

      const tx = await contract.delistNFT(marketItemId);
      await tx.wait();

      alert("Aset NFT berhasil ditarik.");
      loadMarketplace();
    } catch (error) {
      console.error(error);
      alert("Gagal menarik aset.");
    } finally {
      setLoading(false);
    }
  };

  // MEMBACA DAN FORMAT DATA ITEM PASAR
  const loadMarketplace = async () => {
    if (!window.ethereum) return;
    try {
      const provider = new ethers.providers.Web3Provider(window.ethereum);
      
      // Mengantisipasi kegagalan jaringan saat load awal tanpa memblokir aplikasi
      const network = await provider.getNetwork();
      if (network.chainId !== 11155111) return;

      const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, provider);
      const data = await contract.fetchMarketItems();
      
      console.log("Data mentah pasar:", data);

      const formattedItems = await Promise.all(data.map(async (item) => {
        const priceInEth = ethers.utils.formatEther(item.price);
        const tokenIdStr = item.tokenId.toString();
        
        let namaNft = `NFT #${tokenIdStr}`;
        let gambarNft = "https://via.placeholder.com/150";

        if (item.nftContract.toLowerCase() === CONTRACT_ADDRESS.toLowerCase()) {
          try {
            const rawUri = await contract.tokenURI(item.tokenId);
            const httpUri = konversiIpfsKeHttp(rawUri);
            const response = await fetch(httpUri);
            const metadata = await response.json();
            if (metadata.name) namaNft = metadata.name;
            if (metadata.image) gambarNft = konversiIpfsKeHttp(metadata.image);
          } catch (ipfsErr) {
            console.log("Gagal memuat detail metadata IPFS item:", tokenIdStr);
          }
        }

        return {
          marketItemId: item.marketItemId.toString(),
          contractAddress: item.nftContract, // PERBAIKAN UTAMA: Diganti ke 'contractAddress' agar cocok dengan JSX
          tokenId: tokenIdStr,
          seller: item.seller,
          owner: item.owner,
          price: priceInEth,
          name: namaNft,
          image: gambarNft
        };
      }));

      setNftItems(formattedItems); 
    } catch (error) {
      console.error("Gagal load marketplace:", error);
    }
  };

  // FITUR INTEGRASI 5: LOAD NFT SAYA
  const loadMyNFTs = async () => {
    if (!window.ethereum || !account) return;
    
    const cleanApiKey = ALCHEMY_API_KEY ? ALCHEMY_API_KEY.trim() : '';
    let koleksiSaya = [];

    try {
      setLoading(true);
      const provider = new ethers.providers.Web3Provider(window.ethereum);

      // JALUR UTAMA: ALCHEMY API
      if (cleanApiKey && !cleanApiKey.includes("MASUKKAN_")) {
        try {
          const baseUrl = `https://eth-sepolia.g.alchemy.com/nft/v3/${cleanApiKey}/getNFTsForOwner`;
          const params = new URLSearchParams({
            owner: account,
            withMetadata: 'true'
          });

          const response = await fetch(`${baseUrl}?${params.toString()}`);
          if (response.ok) {
            const data = await response.json();
            
            koleksiSaya = data.ownedNfts.map((nft) => {
              let gambarNft = "https://via.placeholder.com/150";
              if (nft.image && nft.image.cachedUrl) gambarNft = nft.image.cachedUrl;
              else if (nft.image && nft.image.originalUrl) gambarNft = konversiIpfsKeHttp(nft.image.originalUrl);
              else if (nft.raw && nft.raw.metadata && nft.raw.metadata.image) gambarNft = konversiIpfsKeHttp(nft.raw.metadata.image);

              return {
                tokenId: nft.tokenId,
                contractAddress: nft.contract.address,
                name: nft.name || nft.contract.name || `NFT #${nft.tokenId}`,
                image: gambarNft
              };
            });
            console.log("Koleksi NFT sukses dimuat via Alchemy API.");
          }
        } catch (alchemyErr) {
          console.log("Alchemy delay, beralih ke direct scan...", alchemyErr);
        }
      }

      // JALUR BACKUP: DIRECT SCAN
      if (koleksiSaya.length === 0) {
        console.log("Menjalankan backup scanning langsung ke smart contract...");
        const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, provider);
        
        let idToken = 1;
        let scanBerjalan = true;

        while (scanBerjalan && idToken <= 30) {
          try {
            const pemilikSah = await contract.ownerOf(idToken);
            
            if (pemilikSah.toLowerCase() === account.toLowerCase()) {
              let namaNft = `NFT #${idToken}`;
              let gambarNft = "https://via.placeholder.com/150";

              try {
                const rawUri = await contract.tokenURI(idToken);
                const httpUri = konversiIpfsKeHttp(rawUri);
                const response = await fetch(httpUri);
                const metadata = await response.json();
                if (metadata.name) namaNft = metadata.name;
                if (metadata.image) gambarNft = konversiIpfsKeHttp(metadata.image);
              } catch (err) {
                console.log("Gagal memuat metadata ID:", idToken);
              }

              koleksiSaya.push({
                tokenId: idToken.toString(),
                contractAddress: CONTRACT_ADDRESS,
                name: namaNft,
                image: gambarNft
              });
            }
            idToken++;
          } catch (error) {
            scanBerjalan = false; 
          }
        }
      }

      setMyNfts(koleksiSaya);
    } catch (error) {
      console.error("Gagal memuat koleksi NFT:", error);
    } finally {
      setLoading(false);
    }
  };

  // Shortcut otomatis mengisi form penjualan dari tab NFT Saya
  const arahkanKeFormJual = (contractAddr, tokenId) => {
    setListContractAddress(contractAddr);
    setListTokenId(tokenId);
    setView('list-form');
  };

  // REAL-TIME EVENT MONITORING (Metamask Sync)
  useEffect(() => {
    loadMarketplace();

    if (window.ethereum) {
      window.ethereum.on('accountsChanged', (accounts) => {
        setAccount(accounts[0] || '');
      });

      window.ethereum.on('chainChanged', () => {
        window.location.reload();
      });
    }
  }, []);

  // Sync ulang data ketika account berubah
  useEffect(() => {
    if (account) {
      loadMyNFTs();
    } else {
      setMyNfts([]);
    }
  }, [account]);

  return (
    <div className="app-container">
      <header className="app-header">
        <h2>Fikri NFT Bursa Hub</h2>
        <nav>
          <button onClick={() => setView('market')} className={view === 'market' ? 'nav-active' : ''}>Etalase Pasar</button>
          <button onClick={() => { setView('my-nfts'); if(account) loadMyNFTs(); }} className={view === 'my-nfts' ? 'nav-active' : ''}>NFT Saya</button>
          <button onClick={() => setView('list-form')} className={view === 'list-form' ? 'nav-active' : ''}>Menu Transaksi</button>
        </nav>
        {account ? (
          <button onClick={disconnectWallet} className="wallet-btn connected">🟢 {account?.slice(0,6)}...{account?.slice(-4)}</button>
        ) : (
          <button onClick={connectWallet} className="wallet-btn">Hubungkan Wallet</button>
        )}
      </header>

      {loading && <div className="loading-bar">Sedang memproses transaksi ke Blockchain Sepolia...</div>}

      {/* VIEW 1: ETALASE MARKETPLACE */}
      {view === 'market' && (
        <main className="market-section">
          <h3>NFT yang Sedang Dijual</h3>
          <div className="nft-grid">
            {nftItems.length === 0 ? <p>Belum ada NFT yang dipajang di pasar saat ini.</p> : null}
            {nftItems.map((nft, idx) => (
              <div className="nft-card" key={idx}>
                <img src={nft.image} alt="NFT" />
                <div className="nft-info">
                  <h4>{nft.name}</h4>
                  <p className="token-id">ID: #{nft.tokenId}</p>
                  <p className="contract-addr">
                    Kontrak: {nft.contractAddress ? `${nft.contractAddress.slice(0,6)}...${nft.contractAddress.slice(-4)}` : "0x00...00"}
                  </p>
                  <p className="price-tag">{nft.price} ETH</p>
                  
                  {account && nft.seller && nft.seller.toLowerCase() === account.toLowerCase() ? (
                    <button onClick={() => handleDelistNFT(nft.marketItemId)} className="btn delist-btn" disabled={loading}>Tarik dari Pasar</button>
                  ) : (
                    <button onClick={() => handleBuyNFT(nft.marketItemId, nft.price)} className="btn buy-btn" disabled={loading}>Beli NFT</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </main>
      )}

      {/* VIEW 2: KOLEKSI NFT SAYA */}
      {view === 'my-nfts' && (
        <main className="market-section">
          <h3>Koleksi NFT Milik Anda (Dalam Dompet)</h3>
          <div className="nft-grid">
            {!account ? <p>Silakan hubungkan wallet Anda terlebih dahulu untuk melihat koleksi.</p> : null}
            {account && myNfts.length === 0 ? <p>Anda belum memiliki aset NFT aktif di dompet ini.</p> : null}
            {account && myNfts.map((nft, idx) => (
              <div className="nft-card" key={idx}>
                <img src={nft.image} alt="NFT" />
                <div className="nft-info">
                  <h4>{nft.name}</h4>
                  <p className="token-id">ID: #{nft.tokenId}</p>
                  <p className="contract-addr" style={{marginBottom: '20px'}}>
                    Alamat Kontrak: {nft.contractAddress ? `${nft.contractAddress.slice(0,8)}...` : "0x00..."}
                  </p>
                  
                  <button onClick={() => arahkanKeFormJual(nft.contractAddress, nft.tokenId)} className="btn buy-btn" style={{background: 'linear-gradient(45deg, #0284c7, #0369a1)'}} disabled={loading}>
                    Jual NFT Ini
                  </button>
                </div>
              </div>
            ))}
          </div>
        </main>
      )}

      {/* VIEW 3: MENU TRANSAKSI FORMS */}
      {view === 'list-form' && (
        <main className="form-section">
          <div className="box-container">
            {/* FORM MINTING */}
            <div className="form-box">
              <h3>Cetak NFT Baru</h3>
              <form onSubmit={handleMintNFT}>
                <label>Nama NFT</label>
                <input type="text" placeholder="Masukkan nama NFT..." value={nftName} onChange={e => setNftName(e.target.value)} required />
                
                <label>File Gambar</label>
                <input type="file" onChange={e => setSelectedFile(e.target.files[0])} accept="image/*" required />
                
                <button type="submit" className="btn-submit" disabled={loading}>Mint & Simpan Ke Blockchain</button>
              </form>
            </div>

            {/* FORM LISTING JUAL */}
            <div className="form-box">
              <h3>Jual NFT (Internal / Kontrak Luar)</h3>
              <form onSubmit={handleListNFT}>
                <label>Alamat Kontrak NFT (Kosongkan jika NFT Buatan Sendiri)</label>
                <input type="text" placeholder="0x..." value={listContractAddress} onChange={e => setListContractAddress(e.target.value)} />
                
                <label>Token ID Resmi</label>
                <input type="number" placeholder="Contoh: 1" value={listTokenId} onChange={e => setListTokenId(e.target.value)} required />
                
                <label>Harga Penawaran (ETH)</label>
                <input type="text" placeholder="Contoh: 0.05" value={listPrice} onChange={e => setListPrice(e.target.value)} required />
                
                <button type="submit" className="btn-submit sell-color" disabled={loading}>Pajang di Marketplace</button>
              </form>
            </div>
          </div>
        </main>
      )}
    </div>
  );
}

export default App;